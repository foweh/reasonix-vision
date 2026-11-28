import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface GlmConfig {
  apiKey?: string;
  baseUrl: string;
  model: string;
}
export interface GlmUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}
const CONFIG_DIR = join(homedir(), ".reasonix");
const CONFIG_PATH = join(CONFIG_DIR, "glm.json");
const LEDGER_PATH = join(CONFIG_DIR, "glm-ledger.json");
const FALLBACK_KEY_PATH = join(homedir(), ".config", "glm", "key");

export function loadGlmConfig(): GlmConfig {
  let file: Partial<GlmConfig> = {};
  try {
    file = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Partial<GlmConfig>;
  } catch {
    /* first run */
  }
  let fallbackKey = "";
  try {
    fallbackKey = readFileSync(FALLBACK_KEY_PATH, "utf8").trim();
  } catch {
    /* key file is optional */
  }
  return {
    apiKey: process.env.GLM_API_KEY?.trim() || file.apiKey?.trim() || fallbackKey,
    baseUrl:
      process.env.GLM_BASE_URL?.trim() ||
      file.baseUrl?.trim() ||
      "https://open.bigmodel.cn/api/paas/v4",
    model: process.env.GLM_MODEL?.trim() || file.model?.trim() || "glm-4-flash",
  };
}
export function saveGlmConfig(patch: Partial<GlmConfig>): GlmConfig {
  const next = { ...loadGlmConfig(), ...patch };
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), { mode: 0o600 });
  return next;
}

export interface GlmLedger {
  date: string;
  calls: number;
  promptTokens: number;
  completionTokens: number;
  rateLimited: number;
}
function today(): string {
  return new Date().toISOString().slice(0, 10);
}
export function readGlmLedger(): GlmLedger {
  try {
    const raw = JSON.parse(readFileSync(LEDGER_PATH, "utf8")) as GlmLedger;
    if (raw.date === today()) return raw;
  } catch {
    /* first call */
  }
  return { date: today(), calls: 0, promptTokens: 0, completionTokens: 0, rateLimited: 0 };
}
export function addGlmLedger(usage: GlmUsage, rateLimited = false): GlmLedger {
  const ledger = readGlmLedger();
  ledger.calls += 1;
  ledger.promptTokens += usage.promptTokens;
  ledger.completionTokens += usage.completionTokens;
  if (rateLimited) ledger.rateLimited += 1;
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2), "utf8");
  return ledger;
}

export class GlmClient {
  private readonly cfg: GlmConfig;
  lastUsage: GlmUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  constructor(cfg: GlmConfig = loadGlmConfig()) {
    this.cfg = cfg;
  }
  get configured(): boolean {
    return Boolean(this.cfg.apiKey);
  }
  get modelName(): string {
    return this.cfg.model;
  }

  async chat(
    prompt: string,
    opts: { system?: string; temperature?: number; maxTokens?: number } = {},
  ): Promise<string> {
    if (!this.cfg.apiKey)
      throw new Error("GLM key 未配置：在「GLM 助手」面板填写，或设 GLM_API_KEY");
    const body = {
      model: this.cfg.model,
      messages: [
        ...(opts.system ? [{ role: "system", content: opts.system }] : []),
        { role: "user", content: prompt },
      ],
      temperature: opts.temperature ?? 0.1,
      max_tokens: opts.maxTokens ?? 400,
      stream: false,
    };
    let lastErr: Error | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      const resp = await fetch(`${this.cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { authorization: `Bearer ${this.cfg.apiKey}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          choices?: { message?: { content?: string } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
        };
        const usage = {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
          totalTokens: data.usage?.total_tokens ?? 0,
        };
        this.lastUsage = usage;
        addGlmLedger(usage, false);
        return data.choices?.[0]?.message?.content ?? "";
      }
      const text = await resp.text().catch(() => "");
      lastErr = new Error(`GLM ${resp.status}: ${text.slice(0, 200)}`);
      if (resp.status === 429 || resp.status >= 500) {
        addGlmLedger({ promptTokens: 0, completionTokens: 0, totalTokens: 0 }, true);
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      break;
    }
    throw lastErr ?? new Error("GLM request failed");
  }
}

export function glmConfigPath(): string {
  return CONFIG_PATH;
}
export function glmCacheDir(): string {
  return process.env.REASONIX_GLM_CACHE_DIR?.trim() || join(CONFIG_DIR, "glm-cache");
}
export function ensureGlmCache(): string {
  const dir = glmCacheDir();
  mkdirSync(dir, { recursive: true });
  return dir;
}
export function hasGlmConfig(): boolean {
  return existsSync(CONFIG_PATH) || Boolean(process.env.GLM_API_KEY);
}
