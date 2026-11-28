import { GlmClient } from "./client.js";
import type {
  FileRole,
  FileSummarizer,
  SummarizeInput,
  SummarizeResult,
} from "./file-map-types.js";

const ROLES = new Set<FileRole>([
  "source",
  "doc",
  "config",
  "data",
  "media",
  "binary",
  "secret",
  "generated",
  "other",
]);
const MAX_SUMMARY = 80;
const MAX_HEAD = 1200;

function jsonObject(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

function cleanSummary(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_SUMMARY);
}

function cleanSymbols(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.length > 0)
    .map((item) => item.slice(0, 80))
    .slice(0, 12);
}

function validRole(value: unknown, fallback: FileRole): FileRole {
  return typeof value === "string" && ROLES.has(value as FileRole) ? (value as FileRole) : fallback;
}

function promptFor(inputs: readonly SummarizeInput[]): string {
  const blocks = inputs.map((input, index) => {
    const head = input.head.replace(/\r/g, "").slice(0, MAX_HEAD);
    return `--- file ${index + 1}\npath: ${input.rel}\nrole: ${input.role}\next: ${input.ext}\nsize: ${input.size}\nhead:\n${head || "(binary/empty)"}`;
  });
  return [
    "给下面每个文件写一句话地图摘要。只根据给出的路径和头部内容，不猜。",
    '只返回 JSON：{"files":[{"path":"原样路径","summary":"≤80字职责","role":"source|doc|config|data|media|binary|generated|other","symbols":["符号名"]}]}',
    "每个输入必须有且只有一条；不要编造路径；看不到内容就写“元数据文件”。",
    ...blocks,
  ].join("\n\n");
}

function parseBatch(raw: string, inputs: readonly SummarizeInput[]): Array<SummarizeResult | null> {
  const obj = jsonObject(raw) as { files?: Array<Record<string, unknown>> } | null;
  if (!obj || !Array.isArray(obj.files)) return inputs.map(() => null);
  const byPath = new Map<string, Record<string, unknown>>();
  for (const item of obj.files) {
    if (typeof item.path === "string") byPath.set(item.path, item);
  }
  return inputs.map((input) => {
    const item = byPath.get(input.rel);
    const summary = cleanSummary(item?.summary);
    if (!summary) return null;
    return {
      summary,
      role: validRole(item?.role, input.role),
      symbols: cleanSymbols(item?.symbols),
    };
  });
}

/** 免费 GLM 摘要器：一次 ≤5 个文件、只给头 1.2KB；失败返回 null，绝不冒充成功。 */
export class GlmFileSummarizer implements FileSummarizer {
  readonly model: string;
  constructor(private readonly client: GlmClient = new GlmClient()) {
    this.model = client.modelName;
  }

  get available(): boolean {
    return this.client.configured;
  }

  async summarize(input: SummarizeInput, signal?: AbortSignal): Promise<SummarizeResult | null> {
    const [result] = await this.summarizeMany([input], signal);
    return result ?? null;
  }

  async summarizeMany(
    inputs: readonly SummarizeInput[],
    signal?: AbortSignal,
  ): Promise<Array<SummarizeResult | null>> {
    if (!this.client.configured || inputs.length === 0) return inputs.map(() => null);
    if (signal?.aborted) throw new Error("aborted");
    const raw = await this.client.chat(promptFor(inputs), {
      system: "你是文件地图摘要器，只做一句话索引，不写代码、不评价。",
      temperature: 0.1,
      maxTokens: 500,
    });
    return parseBatch(raw, inputs);
  }
}

/** 单测/无 key 环境用：明确返回 null，让调用方走本地模板。 */
export class NullFileSummarizer implements FileSummarizer {
  readonly model = "local";
  readonly available = false;
  async summarize(): Promise<null> {
    return null;
  }
  async summarizeMany(inputs: readonly SummarizeInput[]): Promise<Array<null>> {
    return inputs.map(() => null);
  }
}
