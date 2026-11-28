import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { queryMap } from "./file-map-query.js";
import { readFileHead, scanTree } from "./file-map-scanner.js";
import { FileMapStore, mapManifest } from "./file-map-store.js";
import { GlmFileSummarizer } from "./file-map-summarizer.js";
import type {
  FileMapEntry,
  FileMapHit,
  FileMapState,
  FileSummarizer,
  ScanStats,
  SummarizeInput,
  UpdateStats,
} from "./file-map-types.js";

const BATCH_SIZE = 5;

export interface FileMapServiceOptions {
  root: string;
  store?: FileMapStore;
  summarizer?: FileSummarizer;
  maxFiles?: number;
  now?: () => Date;
}

export interface FileMapStatus {
  root: string;
  mapDir: string;
  exists: boolean;
  files: number;
  dirs: number;
  pending: number;
  stale: number;
  glmCalls: number;
  glmBudget: number;
  lastScanAt: string;
  lastError: string;
}

export interface FileMapUpdate extends UpdateStats {
  locked: boolean;
}

function emptyUpdate(locked: boolean): FileMapUpdate {
  return {
    total: 0,
    added: 0,
    modified: 0,
    unchanged: 0,
    removed: 0,
    skipped: 0,
    summarized: 0,
    pending: 0,
    glmCalls: 0,
    errors: [],
    locked,
  };
}

function statsFor(old: Map<string, FileMapEntry>, next: readonly FileMapEntry[]): ScanStats {
  let added = 0;
  let modified = 0;
  let unchanged = 0;
  for (const entry of next) {
    if (entry.kind !== "file") continue;
    const prior = old.get(entry.path);
    if (!prior) added += 1;
    else if (prior.hash !== entry.hash) modified += 1;
    else unchanged += 1;
  }
  const nextPaths = new Set(next.filter((e) => e.kind === "file").map((e) => e.path));
  const removed = [...old.values()].filter(
    (e) => e.kind === "file" && !nextPaths.has(e.path),
  ).length;
  return {
    total: next.filter((e) => e.kind === "file").length,
    added,
    modified,
    unchanged,
    removed,
    skipped: 0,
  };
}

function withStale(
  old: readonly FileMapEntry[],
  next: readonly FileMapEntry[],
  now: () => Date,
): FileMapEntry[] {
  const live = new Set(next.map((e) => e.path));
  const stale = old
    .filter((e) => e.status !== "stale" && e.kind === "file" && !live.has(e.path))
    .map((e) => ({ ...e, status: "stale" as const, updatedAt: now().toISOString() }));
  return [...next, ...stale];
}

function inputFor(entry: FileMapEntry): Promise<SummarizeInput> {
  return readFileHead(entry.path).then((head) => ({
    path: entry.path,
    rel: entry.rel,
    role: entry.role,
    ext: entry.ext,
    size: entry.size,
    head,
  }));
}

export class FileMapService {
  readonly root: string;
  readonly store: FileMapStore;
  private readonly summarizer: FileSummarizer;
  private readonly maxFiles: number | undefined;
  private readonly now: () => Date;

  constructor(opts: FileMapServiceOptions) {
    this.root = resolve(opts.root);
    this.store = opts.store ?? new FileMapStore();
    this.summarizer = opts.summarizer ?? new GlmFileSummarizer();
    this.maxFiles = opts.maxFiles;
    this.now = opts.now ?? (() => new Date());
  }

  /** 首次/手动扫描：只做元数据 + hash + 本地启发式，不调 GLM。 */
  async scan(): Promise<{ stats: ScanStats; files: number; dirs: number; skipped: number }> {
    const prior = await this.store.loadEntries();
    const active = prior.filter((entry) => entry.status !== "stale");
    const oldMap = this.store.entryMap(active);
    const result = await scanTree(this.root, {
      maxFiles: this.maxFiles,
      excludePaths: [this.store.dir],
      previous: oldMap,
    });
    const stats = statsFor(oldMap, result.entries);
    stats.skipped = result.skipped;
    await this.store.saveEntries(withStale(prior, result.entries, this.now));
    const manifest = mapManifest(
      result.entries,
      this.root,
      await this.store.loadManifest(this.root),
    );
    await this.store.saveManifest(manifest);
    return {
      stats,
      files: result.entries.filter((e) => e.kind === "file").length,
      dirs: result.entries.filter((e) => e.kind === "dir").length,
      skipped: result.skipped,
    };
  }

  /** 扫描 + 有预算时摘要待处理条目；失败保留 pending，下次续跑。 */
  async update(opts: { maxGlm?: number; signal?: AbortSignal } = {}): Promise<FileMapUpdate> {
    const release = await this.store.acquireLock();
    if (!release) return emptyUpdate(true);
    try {
      const scan = await this.scan();
      const entries = await this.store.loadEntries();
      const state = await this.store.loadState();
      const remaining = Math.max(0, state.glmBudget - state.glmCalls);
      const budget = Math.max(0, Math.min(remaining, opts.maxGlm ?? remaining));
      const pending = entries.filter((e) => e.status === "pending");
      if (pending.length === 0 || !this.summarizer.available) {
        return {
          ...emptyUpdate(false),
          ...scan.stats,
          skipped: scan.skipped,
          pending: pending.length,
          glmCalls: state.glmCalls,
        };
      }
      let calls = 0;
      let summarized = 0;
      const errors: string[] = [];
      for (let i = 0; i < pending.length && calls < budget; i += BATCH_SIZE) {
        if (opts.signal?.aborted) break;
        const batch = pending.slice(i, i + BATCH_SIZE);
        const inputs = await Promise.all(batch.map(inputFor));
        try {
          const results = this.summarizer.summarizeMany
            ? await this.summarizer.summarizeMany(inputs, opts.signal)
            : await Promise.all(
                inputs.map((input) => this.summarizer.summarize(input, opts.signal)),
              );
          calls += 1;
          summarized += applyResults(entries, batch, results, this.summarizer.model, this.now);
          state.glmCalls += 1;
          state.lastRunAt = this.now().toISOString();
          await this.store.saveEntries(entries);
          await this.store.saveState(state);
        } catch (err) {
          errors.push((err as Error).message.slice(0, 160));
          state.lastError = errors.at(-1) ?? "";
          state.consecutiveFailures += 1;
          await this.store.saveState(state);
          break;
        }
      }
      state.lastRunAt = this.now().toISOString();
      if (summarized > 0) state.consecutiveFailures = 0;
      await this.store.saveState(state);
      return {
        ...emptyUpdate(false),
        ...scan.stats,
        skipped: scan.skipped,
        summarized,
        pending: entries.filter((e) => e.status === "pending").length,
        glmCalls: state.glmCalls,
        errors,
      };
    } finally {
      await release();
    }
  }

  async find(query: string, limit = 5, scope?: string): Promise<FileMapHit[]> {
    const actualScope = scope ?? this.root;
    const entries = await this.store.loadEntries();
    if (!actualScope) return queryMap(entries, query, limit);
    const scoped = entries.filter(
      (entry) => entry.path === actualScope || entry.path.startsWith(`${actualScope}/`),
    );
    return queryMap(scoped, query, limit);
  }

  async status(): Promise<FileMapStatus> {
    const entries = await this.store.loadEntries();
    const state = await this.store.loadState();
    const manifest = await this.store.loadManifest(this.root);
    const exists = await stat(this.store.dir)
      .then(() => true)
      .catch(() => false);
    return {
      root: this.root,
      mapDir: this.store.dir,
      exists,
      files: entries.filter((e) => e.kind === "file" && e.status !== "stale").length,
      dirs: entries.filter((e) => e.kind === "dir" && e.status !== "stale").length,
      pending: entries.filter((e) => e.status === "pending").length,
      stale: entries.filter((e) => e.status === "stale").length,
      glmCalls: state.glmCalls,
      glmBudget: state.glmBudget,
      lastScanAt: manifest.lastScanAt,
      lastError: state.lastError,
    };
  }
}

function applyResults(
  entries: FileMapEntry[],
  batch: readonly FileMapEntry[],
  results: ReadonlyArray<{ summary: string; role: FileMapEntry["role"]; symbols: string[] } | null>,
  model: string,
  now: () => Date,
): number {
  let applied = 0;
  for (let i = 0; i < batch.length; i++) {
    const result = results[i];
    const entry = batch[i];
    if (!result || !entry) continue;
    if (!result.summary.trim()) continue;
    entry.summary = result.summary.slice(0, 80);
    entry.role = result.role;
    if (result.symbols.length > 0) entry.symbols = result.symbols.slice(0, 12);
    entry.status = "ok";
    entry.model = model;
    entry.updatedAt = now().toISOString();
    applied += 1;
  }
  return applied;
}

/** CLI/测试共用：默认地图状态。 */
export function defaultState(): FileMapState {
  return {
    date: new Date().toISOString().slice(0, 10),
    glmCalls: 0,
    glmBudget: 250,
    lastRunAt: "",
    lastError: "",
    consecutiveFailures: 0,
  };
}
