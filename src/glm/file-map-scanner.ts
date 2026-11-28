import { createHash } from "node:crypto";
import type { Dirent } from "node:fs";
import { open, readdir, stat } from "node:fs/promises";
import { basename, extname, join, relative, sep } from "node:path";
import type { FileEntryKind, FileEntryStatus, FileMapEntry, FileRole } from "./file-map-types.js";

const DEFAULT_MAX_FILES = 100_000;
const DEFAULT_MAX_DEPTH = 20;
const SAMPLE_BYTES = 64 * 1024;
const TEXT_HEAD_BYTES = 4096;

const SKIP_DIR_NAMES = new Set([
  ".git",
  ".hg",
  ".svn",
  ".reasonix",
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".cache",
  "target",
  "vendor",
  "__pycache__",
  ".venv",
  "venv",
  "site-packages",
  "Cache",
  "Code Cache",
  "GPUCache",
  "Crashpad",
]);

const SECRET_DIR_NAMES = new Set([".ssh", ".gnupg", "Keychains"]);
const SECRET_NAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".npmrc",
  ".netrc",
  "id_rsa",
  "id_ed25519",
  "credentials",
  "cookies",
  "Login Data",
]);
const SECRET_SUFFIXES = new Set([".pem", ".p12", ".pfx", ".key"]);
const SECRET_HINTS = /(token|secret|credential|password|passwd|cookie)/i;

const SOURCE_EXT = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".java",
  ".kt",
  ".c",
  ".h",
  ".cc",
  ".cpp",
  ".hpp",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".swift",
  ".scala",
  ".cs",
  ".vue",
  ".svelte",
  ".astro",
]);
const DOC_EXT = new Set([".md", ".markdown", ".txt", ".rst", ".adoc", ".pdf", ".doc", ".docx"]);
const CONFIG_EXT = new Set([
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".conf",
  ".xml",
  ".properties",
  ".gradle",
]);
const MEDIA_EXT = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".svg",
  ".ico",
  ".mp4",
  ".mov",
  ".mkv",
  ".mp3",
  ".wav",
  ".flac",
  ".ogg",
]);
const BINARY_EXT = new Set([
  ".zip",
  ".tar",
  ".gz",
  ".tgz",
  ".bz2",
  ".xz",
  ".7z",
  ".rar",
  ".jar",
  ".war",
  ".exe",
  ".dll",
  ".so",
  ".dylib",
  ".bin",
  ".dat",
  ".db",
  ".sqlite",
  ".woff",
  ".woff2",
  ".ttf",
]);

export interface ScanOptions {
  maxFiles?: number;
  maxDepth?: number;
  /** 额外跳过的绝对路径（例如本工具自己的地图目录）。 */
  excludePaths?: string[];
  /** 旧地图；用于 size/mtime 未变时复用 hash/摘要。 */
  previous?: Map<string, FileMapEntry>;
}

export interface ScanResult {
  entries: FileMapEntry[];
  skipped: number;
  truncated: boolean;
}

/** 跨平台统一 `/`，避免 Windows 反斜杠导致重复条目。 */
export function normalizeRel(input: string): string {
  return input.split(sep).join("/");
}

/** 路径分类只用于“要不要交 GLM”，不是权限判断。 */
export function classifyRole(path: string): FileRole {
  const ext = extname(path).toLowerCase();
  if (SECRET_NAMES.has(basename(path)) || SECRET_SUFFIXES.has(ext)) return "secret";
  if (SECRET_HINTS.test(basename(path))) return "secret";
  if (SOURCE_EXT.has(ext)) return "source";
  if (DOC_EXT.has(ext)) return "doc";
  if (CONFIG_EXT.has(ext)) return "config";
  if (MEDIA_EXT.has(ext)) return "media";
  if (BINARY_EXT.has(ext)) return "binary";
  return "other";
}

export function isSecretPath(path: string): boolean {
  const parts = normalizeRel(path).split("/");
  const name = parts.at(-1) ?? "";
  const inSecretDir = parts.some((p) => SECRET_DIR_NAMES.has(p));
  return inSecretDir || SECRET_NAMES.has(name) || SECRET_SUFFIXES.has(extname(name).toLowerCase());
}

/** 大文件只采样首尾，避免为了增量判断整读 10GB 文件。 */
async function hashFile(
  path: string,
  size: number,
): Promise<{ hash: string; kind: "full" | "sampled" }> {
  const handle = await open(path, "r");
  try {
    const hash = createHash("sha256");
    if (size <= 2 * SAMPLE_BYTES) {
      hash.update(await handle.readFile());
      return { hash: `sha256:${hash.digest("hex")}`, kind: "full" };
    }
    const head = Buffer.alloc(SAMPLE_BYTES);
    const tail = Buffer.alloc(SAMPLE_BYTES);
    await handle.read(head, 0, SAMPLE_BYTES, 0);
    await handle.read(tail, 0, SAMPLE_BYTES, size - SAMPLE_BYTES);
    hash.update(String(size));
    hash.update(head);
    hash.update(tail);
    return { hash: `sha256:${hash.digest("hex")}`, kind: "sampled" };
  } finally {
    await handle.close();
  }
}

/** 读文件头，截断到 4KB；二进制返回空串。 */
export async function readFileHead(path: string): Promise<string> {
  const handle = await open(path, "r");
  try {
    const buf = Buffer.alloc(TEXT_HEAD_BYTES);
    const { bytesRead } = await handle.read(buf, 0, TEXT_HEAD_BYTES, 0);
    if (buf.subarray(0, bytesRead).includes(0)) return "";
    return buf.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

const SYMBOL_PATTERNS: RegExp[] = [
  /\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g,
  /\bclass\s+([A-Za-z_$][\w$]*)/g,
  /\binterface\s+([A-Za-z_$][\w$]*)/g,
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/g,
  /\bdef\s+([A-Za-z_]\w*)/g,
  /\bfn\s+([A-Za-z_]\w*)/g,
  /\bfunc\s+([A-Za-z_]\w*)/g,
];

export function extractSymbols(text: string): string[] {
  const found = new Set<string>();
  for (const pattern of SYMBOL_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const name = match[1];
      if (name && name.length <= 80) found.add(name);
      if (found.size >= 12) return [...found];
    }
  }
  return [...found];
}

function localSummary(rel: string, role: FileRole): string {
  const name = basename(rel);
  if (role === "secret") return "凭据/敏感文件（未读内容，不交 GLM）";
  if (role === "media") return `媒体文件：${name}（仅记录元数据）`;
  if (role === "binary") return `二进制/压缩文件：${name}`;
  if (role === "source") return `源码文件：${name}`;
  if (role === "doc") return `文档：${name}`;
  if (role === "config") return `配置文件：${name}`;
  return `文件：${name}`;
}

function statusFor(role: FileRole): FileEntryStatus {
  if (role === "secret" || role === "media" || role === "binary") return "skipped";
  return "pending";
}

function reuse(old: FileMapEntry | undefined): boolean {
  return Boolean(old && old.status !== "stale" && old.hashKind !== "none");
}

async function fileEntry(
  root: string,
  path: string,
  role: FileRole,
  old: FileMapEntry | undefined,
): Promise<{ entry: FileMapEntry; skipped: boolean }> {
  const st = await stat(path);
  const rel = normalizeRel(relative(root, path));
  const base = {
    v: 1 as const,
    root,
    path,
    rel,
    kind: "file" as FileEntryKind,
    ext: extname(path).toLowerCase(),
    size: st.size,
    mtimeMs: st.mtimeMs,
    role,
  };
  if (isSecretPath(path)) {
    return {
      entry: {
        ...base,
        hash: "",
        hashKind: "none",
        summary: localSummary(rel, "secret"),
        symbols: [],
        status: "skipped" as const,
        model: "local",
        updatedAt: new Date().toISOString(),
      },
      skipped: true,
    };
  }
  if (old && reuse(old) && old.size === st.size && old.mtimeMs === st.mtimeMs) {
    return {
      entry: { ...old, path, rel, root },
      skipped: false,
    };
  }
  const { hash, kind } = await hashFile(path, st.size);
  if (old && old.hash === hash) {
    return {
      entry: { ...old, path, rel, root, mtimeMs: st.mtimeMs, size: st.size },
      skipped: false,
    };
  }
  const head =
    role === "source" || role === "doc" || role === "config" || role === "other"
      ? await readFileHead(path)
      : "";
  return {
    entry: {
      ...base,
      hash,
      hashKind: kind,
      summary: localSummary(rel, role),
      symbols: head ? extractSymbols(head) : [],
      status: statusFor(role),
      model: "local",
      updatedAt: new Date().toISOString(),
    },
    skipped: statusFor(role) === "skipped",
  };
}

function dirEntry(root: string, path: string): FileMapEntry {
  const rel = normalizeRel(relative(root, path)) || ".";
  return {
    v: 1,
    root,
    path,
    rel,
    kind: "dir",
    ext: "",
    size: 0,
    mtimeMs: 0,
    hash: "",
    hashKind: "none",
    role: "other",
    summary: rel === "." ? "项目/根目录" : `目录：${basename(path)}`,
    symbols: [],
    status: "ok",
    model: "local",
    updatedAt: new Date().toISOString(),
  };
}

export async function scanTree(root: string, opts: ScanOptions = {}): Promise<ScanResult> {
  const rootPath = root;
  const maxFiles = opts.maxFiles ?? DEFAULT_MAX_FILES;
  const maxDepth = opts.maxDepth ?? DEFAULT_MAX_DEPTH;
  const excluded = (opts.excludePaths ?? []).map((p) => normalizeRel(p).replace(/^\/$/, ""));
  const out: FileMapEntry[] = [dirEntry(rootPath, rootPath)];
  let skipped = 0;
  let truncated = false;

  async function visit(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth || out.length >= maxFiles) {
      truncated = out.length >= maxFiles;
      return;
    }
    let items: Dirent[];
    try {
      items = await readdir(dir, { withFileTypes: true });
    } catch {
      skipped += 1;
      return;
    }
    for (const item of items) {
      if (out.length >= maxFiles) {
        truncated = true;
        return;
      }
      const full = join(dir, item.name);
      if (excluded.some((p) => normalizeRel(full).startsWith(p))) continue;
      if (item.isSymbolicLink()) {
        skipped += 1;
        continue;
      }
      if (item.isDirectory()) {
        if (SKIP_DIR_NAMES.has(item.name)) {
          skipped += 1;
          continue;
        }
        out.push(dirEntry(rootPath, full));
        await visit(full, depth + 1);
        continue;
      }
      if (!item.isFile()) {
        skipped += 1;
        continue;
      }
      const role = isSecretPath(full) ? "secret" : classifyRole(full);
      try {
        const result = await fileEntry(rootPath, full, role, opts.previous?.get(full));
        out.push(result.entry);
        if (result.skipped) skipped += 1;
      } catch {
        skipped += 1;
      }
    }
  }

  await visit(rootPath, 0);
  return { entries: out, skipped, truncated };
}
