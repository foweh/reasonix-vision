/** Parse the code blocks Doubao returns and write them into an isolated staging directory. */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize, relative } from "node:path";
import type { WebAiCodeBlock } from "../webai/session.js";
import type { DelegationArtifact } from "./types.js";

const ALLOWED_EXT = new Set([".html", ".css", ".js", ".mjs", ".json", ".md", ".txt"]);
const LANG_TO_EXT: Record<string, string> = {
  html: ".html",
  css: ".css",
  js: ".js",
  javascript: ".js",
  mjs: ".mjs",
  ts: ".js",
  typescript: ".js",
  json: ".json",
  md: ".md",
  markdown: ".md",
  txt: ".txt",
};

function sanitizePath(raw: string): string | null {
  const value = raw
    .trim()
    .replace(/^["'`]|["'`]$/g, "")
    .replace(/\\/g, "/");
  if (!value || value.startsWith("/") || value.includes("../") || value.includes("/.."))
    return null;
  const ext = extname(value).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return null;
  if (!/^[\w./-]+$/.test(value)) return null;
  const normalized = normalize(value);
  if (normalized.startsWith("..") || normalized.includes(`..${"/"}`)) return null;
  return normalized;
}

function filenameFromHint(hint: string): string | null {
  const cleaned = hint.replace(/^[\s#*`>-]+/, "").trim();
  const match = /^(?:file:\s*)?([\w./-]+\.(?:html|css|js|mjs|json|md|txt))$/i.exec(cleaned);
  return match?.[1] ?? null;
}

function defaultName(lang: string, body: string, used: Set<string>, index: number): string {
  const ext = LANG_TO_EXT[lang] ?? "";
  if (ext === ".html") {
    const base = used.has("index.html") ? `page-${index}.html` : "index.html";
    return base;
  }
  if (ext === ".css") return used.has("styles.css") ? `styles-${index}.css` : "styles.css";
  if (ext === ".js" || ext === ".mjs") {
    if (/createServer|http\.createServer|Bun\.serve|Deno\.serve/.test(body)) {
      return used.has("server.js") ? `server-${index}.js` : "server.js";
    }
    return used.has("app.js") ? `app-${index}.js` : "app.js";
  }
  if (ext === ".md") return used.has("README.md") ? `notes-${index}.md` : "README.md";
  if (ext === ".json") return used.has("package.json") ? `data-${index}.json` : "package.json";
  return `snippet-${index}.txt`;
}

/** Return artifacts from fenced blocks. A bare `<html>` document is accepted as index.html. */
export function parseDelegationArtifacts(text: string): DelegationArtifact[] {
  const out: DelegationArtifact[] = [];
  const used = new Set<string>();
  const fence = /```([^\n]*)\n([\s\S]*?)```/g;
  let index = 0;
  for (;;) {
    const match = fence.exec(text);
    if (!match) break;
    index++;
    const hint = (match[1] ?? "").trim();
    const body = (match[2] ?? "").replace(/\r\n/g, "\n").trim();
    if (!body) continue;
    const fromHint = filenameFromHint(hint);
    const lang = hint.toLowerCase().replace(/^[.\s]+/, "");
    const ext = fromHint ? extname(fromHint).toLowerCase() : (LANG_TO_EXT[lang] ?? "");
    if (!fromHint && !ext) continue;
    if (fromHint && !ALLOWED_EXT.has(ext)) continue;
    const name = fromHint ?? defaultName(lang, body, used, index);
    const safe = sanitizePath(name);
    if (!safe || used.has(safe)) continue;
    used.add(safe);
    out.push({ path: safe, content: body });
  }
  if (out.length === 0 && /<html[\s>]/i.test(text))
    out.push({ path: "index.html", content: text.trim() });
  if (out.length === 0) {
    const server = /(?:createServer|http\.createServer)/.test(text);
    if (server) out.push({ path: "server.js", content: text.trim() });
  }
  return out;
}

/** Prefer DOM code blocks: innerText strips fences, but `pre > code` preserves the full source. */
export function parseDelegationCodeBlocks(blocks: WebAiCodeBlock[]): DelegationArtifact[] {
  const out: DelegationArtifact[] = [];
  const used = new Set<string>();
  let index = 0;
  for (const block of blocks) {
    index++;
    const code = block.code.replace(/\r\n/g, "\n").trim();
    if (!code) continue;
    const rawLangText = block.lang ?? "";
    const rawLang = rawLangText.toLowerCase();
    const langAsFile = /^[\w.-]+\.(?:html|css|js|mjs|json|md|txt)$/i.test(rawLangText)
      ? rawLangText
      : null;
    const explicit = block.name
      ? sanitizePath(block.name)
      : langAsFile
        ? sanitizePath(langAsFile)
        : null;
    const lang = langAsFile ? extname(langAsFile).slice(1) : rawLang;
    const name = explicit ?? defaultName(lang, code, used, index);
    const safe = sanitizePath(name);
    if (!safe || used.has(safe)) continue;
    used.add(safe);
    out.push({ path: safe, content: code });
  }
  return out;
}

export interface WrittenArtifacts {
  dir: string;
  files: string[];
}

/** Write into a fresh directory; existing user files are never overwritten. */
export function writeDelegationArtifacts(
  rootDir: string,
  slug: string,
  artifacts: DelegationArtifact[],
): WrittenArtifacts {
  if (!artifacts.length) throw new Error("没有可落盘的代码文件");
  const safeSlug = /^[a-z0-9-]+$/.test(slug) ? slug : "delegation-task";
  const base = join(rootDir, "delegations");
  mkdirSync(base, { recursive: true });
  let target = join(base, safeSlug);
  let n = 2;
  while (existsSync(target)) target = join(base, `${safeSlug}-${n++}`);
  mkdirSync(target, { recursive: true });
  for (const artifact of artifacts) {
    const safePath = sanitizePath(artifact.path);
    if (!safePath) throw new Error(`非法文件路径: ${artifact.path}`);
    const dest = join(target, safePath);
    const rel = relative(target, dest);
    if (rel.startsWith("..") || rel.includes(".." + "/"))
      throw new Error(`越界路径: ${artifact.path}`);
    mkdirSync(join(dest, ".."), { recursive: true });
    writeFileSync(dest, artifact.content, "utf8");
  }
  const files = listFiles(target);
  return { dir: target, files };
}

export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string, prefix = ""): void => {
    for (const name of readdirSync(current)) {
      const abs = join(current, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(abs).isDirectory()) walk(abs, rel);
      else out.push(rel);
    }
  };
  walk(dir);
  return out;
}

export function readText(dir: string, rel: string): string {
  return readFileSync(join(dir, rel), "utf8");
}
