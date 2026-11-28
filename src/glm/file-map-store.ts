import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { FileMapEntry, FileMapManifest, FileMapState } from "./file-map-types.js";

const MAP_DIR_ENV = "REASONIX_FILE_MAP_DIR";
const MAP_DIR_DEFAULT = join(homedir(), ".reasonix", "file-map");

export function fileMapDir(): string {
  return process.env[MAP_DIR_ENV]?.trim() || MAP_DIR_DEFAULT;
}

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  await ensureDir(dirname(path));
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(tmp, path);
}

export function emptyState(): FileMapState {
  return {
    date: new Date().toISOString().slice(0, 10),
    glmCalls: 0,
    glmBudget: 250,
    lastRunAt: "",
    lastError: "",
    consecutiveFailures: 0,
  };
}

export function emptyManifest(root: string): FileMapManifest {
  const now = new Date().toISOString();
  return {
    v: 1,
    roots: [root],
    excludeDirs: [],
    createdAt: now,
    lastScanAt: now,
    fileCount: 0,
    dirCount: 0,
    pendingCount: 0,
  };
}

export class FileMapStore {
  readonly dir: string;

  constructor(dir = fileMapDir()) {
    this.dir = dir;
  }

  private path(name: string): string {
    return join(this.dir, name);
  }

  async loadManifest(root: string): Promise<FileMapManifest> {
    return readJson(this.path("manifest.json"), emptyManifest(root));
  }

  async saveManifest(manifest: FileMapManifest): Promise<void> {
    await writeJson(this.path("manifest.json"), manifest);
  }

  async loadState(): Promise<FileMapState> {
    const state = await readJson(this.path("state.json"), emptyState());
    if (state.date !== new Date().toISOString().slice(0, 10)) {
      return { ...emptyState(), glmBudget: state.glmBudget || 250 };
    }
    return state;
  }

  async saveState(state: FileMapState): Promise<void> {
    await writeJson(this.path("state.json"), state);
  }

  /** 流式读取 JSONL；坏行跳过，避免一次坏写毁掉整张地图。 */
  async loadEntries(): Promise<FileMapEntry[]> {
    let raw = "";
    try {
      raw = await readFile(this.path("entries.jsonl"), "utf8");
    } catch {
      return [];
    }
    const out: FileMapEntry[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const entry = JSON.parse(trimmed) as FileMapEntry;
        if (entry?.v === 1 && typeof entry.path === "string") out.push(entry);
      } catch {
        /* skip corrupt line */
      }
    }
    return out;
  }

  /** 原子覆盖写：临时文件 + rename；中途失败不会留下半张地图。 */
  async saveEntries(entries: readonly FileMapEntry[]): Promise<void> {
    await ensureDir(this.dir);
    const tmp = `${this.path("entries.jsonl")}.${process.pid}.${Date.now()}.tmp`;
    const body = entries.map((e) => JSON.stringify(e)).join("\n");
    await writeFile(tmp, body ? `${body}\n` : "", { mode: 0o600 });
    await rename(tmp, this.path("entries.jsonl"));
  }

  /** 单实例锁；返回 release。拿不到锁时调用方应跳过本轮。 */
  async acquireLock(): Promise<(() => Promise<void>) | null> {
    await ensureDir(this.dir);
    const lock = this.path("lock");
    try {
      const handle = await open(lock, "wx", 0o600);
      await handle.writeFile(String(process.pid));
      return async () => {
        await handle.close().catch(() => {});
        await rm(lock, { force: true });
      };
    } catch {
      try {
        const { mtimeMs } = await stat(lock);
        if (Date.now() - mtimeMs < 6 * 60 * 60 * 1000) return null;
        await rm(lock, { force: true });
        return this.acquireLock();
      } catch {
        return null;
      }
    }
  }

  entryMap(entries: readonly FileMapEntry[]): Map<string, FileMapEntry> {
    return new Map(entries.map((entry) => [entry.path, entry]));
  }
}

export function mapManifest(
  entries: readonly FileMapEntry[],
  root: string,
  previous?: FileMapManifest,
): FileMapManifest {
  const base = previous ?? emptyManifest(root);
  return {
    ...base,
    roots: base.roots.includes(root) ? base.roots : [...base.roots, root],
    lastScanAt: new Date().toISOString(),
    fileCount: entries.filter((e) => e.kind === "file").length,
    dirCount: entries.filter((e) => e.kind === "dir").length,
    pendingCount: entries.filter((e) => e.status === "pending").length,
  };
}
