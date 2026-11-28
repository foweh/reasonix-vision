import type { FileMapEntry, FileMapHit } from "./file-map-types.js";

const CJK = /[\u3400-\u9fff]/;
const SUGGEST =
  "未命中：精确标识符用 search_content；文件名用 search_files/glob；符号定义用 navkeeper locate。";

function normalize(text: string): string {
  return text.toLowerCase().replace(/\\/g, "/");
}

/** 中文按“整段 + 双字”切；英文按空格/标点切，避免整句变成一个词。 */
export function queryTerms(query: string): string[] {
  const lower = normalize(query).trim();
  const out = new Set<string>();
  for (const part of lower.split(/[\s,，。;；:：/\\|()[\]{}"'`]+/)) {
    if (part.length >= 2 && !CJK.test(part)) out.add(part);
  }
  if (CJK.test(lower)) {
    for (let i = 0; i < lower.length - 1; i++) {
      const pair = lower.slice(i, i + 2);
      if (CJK.test(pair)) out.add(pair);
    }
  }
  if (out.size === 0 && lower) out.add(lower);
  return [...out].slice(0, 12);
}

function scoreEntry(entry: FileMapEntry, query: string, terms: string[]): FileMapHit {
  const q = normalize(query);
  const rel = normalize(entry.rel);
  const summary = normalize(entry.summary);
  const base = rel.split("/").at(-1) ?? "";
  let score = 0;
  let why = "";
  const compact = (text: string) => normalize(text).replace(/[^a-z0-9]/g, "");
  if (compact(base.replace(/\.[^.]+$/, "")) === compact(q)) {
    score += 12;
    why = `文件名精确命中 ${q}`;
  }
  if (entry.symbols.some((s) => normalize(s) === q)) {
    score += 14;
    why = `符号精确命中 ${q}`;
    if (/^(tests|__tests__|spec)\//.test(rel) || rel.includes("/tests/")) score -= 6;
    if (entry.role !== "source") score -= 4;
  }
  for (const term of terms) {
    if (rel.includes(term)) {
      score += 5;
      why ||= `路径含 ${term}`;
    }
    if (base.includes(term)) {
      score += 3;
      why ||= `文件名含 ${term}`;
    }
    if (summary.includes(term)) {
      score += 2;
      why ||= `摘要含 ${term}`;
    }
    if (entry.symbols.some((s) => normalize(s).includes(term))) {
      score += 4;
      why ||= `符号含 ${term}`;
    }
  }
  if (q.length >= 2 && rel.includes(q)) {
    score += 6;
    why = `路径精确含 ${q}`;
  }
  if (score > 0 && !why) why = "路径/摘要相关";
  return { entry, score, why };
}

/** 本地查询 0 模型调用；只返回 top-N，绝不返回正文。 */
export function queryMap(entries: readonly FileMapEntry[], query: string, limit = 5): FileMapHit[] {
  const terms = queryTerms(query);
  return entries
    .filter((entry) => entry.kind === "file" && entry.role !== "secret" && entry.status !== "stale")
    .map((entry) => scoreEntry(entry, query, terms))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.rel.length - b.entry.rel.length)
    .slice(0, Math.max(1, Math.min(limit, 8)));
}

export function formatHits(query: string, hits: readonly FileMapHit[], maxChars = 1200): string {
  if (hits.length === 0) return `query: ${query}\n\n${SUGGEST}`;
  const lines = [`query: ${query}`, `results (${hits.length}):`];
  let chars = query.length + 20;
  for (const [index, hit] of hits.entries()) {
    const line = `${index + 1}. ${hit.entry.rel}  [${hit.entry.role}]  ${hit.entry.summary}  (${hit.why})`;
    if (chars + line.length > maxChars) break;
    lines.push(line);
    chars += line.length;
  }
  return lines.join("\n");
}
