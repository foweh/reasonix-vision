import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile, readdir, stat } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { GlmClient, ensureGlmCache } from "./client.js";

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  "target",
  "vendor",
]);
const TEXT_EXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|go|rs|py|java|kt|md|txt|json|toml|yaml|yml|css|html|sh|sql)$/i;
interface Candidate {
  path: string;
  score: number;
  head: string;
}

function cacheKey(parts: string[]): string {
  return createHash("sha1").update(parts.join("\n")).digest("hex").slice(0, 16);
}
function cachePath(kind: string, key: string): string {
  return join(ensureGlmCache(), kind, `${key}.json`);
}
function readCache<T>(kind: string, key: string): T | null {
  try {
    return JSON.parse(readFileSync(cachePath(kind, key), "utf8")) as T;
  } catch {
    return null;
  }
}
function writeCache(kind: string, key: string, value: unknown): void {
  const p = cachePath(kind, key);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(value, null, 2), "utf8");
}

async function walk(root: string, limit = 1200): Promise<string[]> {
  const out: string[] = [];
  async function visit(dir: string): Promise<void> {
    if (out.length >= limit) return;
    let entries: { name: string; isDirectory(): boolean; isFile(): boolean }[];
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= limit) return;
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await visit(join(dir, e.name));
      } else if (e.isFile() && TEXT_EXT.test(e.name)) out.push(join(dir, e.name));
    }
  }
  await visit(root);
  return out;
}

async function head(path: string, lines = 12): Promise<string> {
  try {
    return (await readFile(path, "utf8")).split(/\r?\n/).slice(0, lines).join("\n").slice(0, 800);
  } catch {
    return "";
  }
}

export class GlmAssistant {
  constructor(private readonly client: GlmClient = new GlmClient()) {}

  async findDocs(
    query: string,
    root: string,
  ): Promise<{ cached: boolean; raw: string; candidates: string[] }> {
    const key = cacheKey([query, root]);
    const cached = readCache<{ raw: string; candidates: string[] }>("docs", key);
    if (cached) return { cached: true, ...cached };
    const files = await walk(root, 800);
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const candidates: Candidate[] = [];
    for (const p of files) {
      const rel = relative(root, p);
      const lowerPath = rel.toLowerCase();
      let score = 0;
      for (const t of terms) if (lowerPath.includes(t)) score += 3;
      if (score === 0) {
        const h = await head(p, 40);
        const lower = h.toLowerCase();
        for (const t of terms) if (lower.includes(t)) score += 1;
      }
      if (score > 0) candidates.push({ path: rel, score, head: await head(p, 12) });
    }
    candidates.sort((a, b) => b.score - a.score);
    const top = candidates.slice(0, 18);
    if (top.length === 0)
      return { cached: false, raw: "本地没有命中；换个关键词，或直接给目录。", candidates: [] };
    if (!this.client.configured) {
      const topPaths = top.slice(0, 8).map((c) => c.path);
      return {
        cached: false,
        raw: `未配置 GLM key；已用本地关键词粗筛（0 token）。\n${topPaths.join("\n")}`,
        candidates: topPaths,
      };
    }
    const prompt = [
      `用户要在仓库里找：${query}`,
      "下面是本地粗筛出的候选文件（路径 + 开头片段）。",
      '请只返回 JSON：{"files":[{"path":"...","why":"一句话","lines":"建议读哪几段"}]}',
      "最多 8 个；不确定的不要列。",
      top.map((c) => `--- ${c.path}\n${c.head}`).join("\n\n"),
    ].join("\n\n");
    const raw = await this.client.chat(prompt, {
      system: "你是文档定位助手，只做候选与摘录，不写代码。",
    });
    const paths = parsePaths(
      raw,
      top.map((c) => c.path),
    );
    writeCache("docs", key, { raw, candidates: paths });
    return { cached: false, raw, candidates: paths };
  }

  async fileMap(root: string): Promise<{ cached: boolean; raw: string; files: number }> {
    let stamp = "";
    try {
      stamp = String((await stat(root)).mtimeMs);
    } catch {
      stamp = "missing";
    }
    const key = cacheKey([root, stamp]);
    const cached = readCache<{ raw: string; files: number }>("map", key);
    if (cached) return { cached: true, ...cached };
    const all = await walk(root, 600);
    const sample = all.slice(0, 220);
    if (!this.client.configured) {
      const rels = sample.map((p) => relative(root, p));
      const tree = rels.map((p) => `  ${p}`).join("\n");
      return {
        cached: false,
        raw: `未配置 GLM key；本地文件地图（0 token，${sample.length} 个文件）\n${tree}`,
        files: sample.length,
      };
    }
    const lines = await Promise.all(
      sample.map(async (p) => `--- ${relative(root, p)}\n${await head(p, 4)}`),
    );
    const prompt = [
      `给目录 ${root} 做文件地图。`,
      '只返回 JSON：{"tree":"目录树文本","files":[{"path":"...","role":"一句话职责","kind":"entry|config|source|doc|generated"}]}',
      "kind 只能是 entry/config/source/doc/generated；最多 120 个文件。",
      "不要编造不存在的文件。",
      lines.join("\n\n"),
    ].join("\n\n");
    const raw = await this.client.chat(prompt, {
      system: "你是文件地图助手。只根据给定文件列表归纳，不猜。",
    });
    writeCache("map", key, { raw, files: sample.length });
    return { cached: false, raw, files: sample.length };
  }

  get configured(): boolean {
    return this.client.configured;
  }
}

function parsePaths(raw: string, candidates: string[]): string[] {
  try {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      const obj = JSON.parse(raw.slice(start, end + 1)) as { files?: { path?: string }[] };
      const paths = (obj.files ?? []).map((f) => f.path).filter((p): p is string => Boolean(p));
      if (paths.length) return paths;
    }
  } catch {
    /* fall through */
  }
  return candidates.filter((p) => raw.includes(p)).slice(0, 8);
}

export function clearGlmCache(): void {
  const dir = ensureGlmCache();
  for (const sub of ["docs", "map"]) {
    try {
      rmSync(join(dir, sub), { recursive: true, force: true });
    } catch {
      /* best-effort */
    }
  }
}
