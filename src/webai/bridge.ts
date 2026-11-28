import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import type { WebAiManager } from "./session.js";
import { WEB_AI_SITES, getSite } from "./sites.js";

function json(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}
async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}
function lastUserText(messages: unknown): string {
  if (!Array.isArray(messages)) return "";
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i] as { role?: string; content?: unknown };
    if (m?.role !== "user") continue;
    if (typeof m.content === "string") return m.content;
    if (Array.isArray(m.content))
      return m.content
        .map((p) => (typeof p === "string" ? p : ((p as { text?: string })?.text ?? "")))
        .filter(Boolean)
        .join("\n");
  }
  return "";
}
function modelToSite(model: string): string | null {
  const m = model.trim().toLowerCase();
  if (m.endsWith("-web")) return m.slice(0, -4);
  return getSite(m)?.id ?? null;
}

export interface BridgeOptions {
  port?: number;
  host?: string;
}

export class WebAiBridge {
  private server: Server | null = null;
  readonly port: number;
  readonly host: string;
  constructor(
    private readonly manager: WebAiManager,
    opts: BridgeOptions = {},
  ) {
    this.port = opts.port ?? 9417;
    this.host = opts.host ?? "127.0.0.1";
  }
  get url(): string {
    return `http://${this.host}:${this.port}/v1`;
  }

  async start(): Promise<string> {
    if (this.server) return this.url;
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(this.port, this.host, () => resolve());
    });
    return this.url;
  }

  async stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    if (!s) return;
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? "/", `http://${this.host}:${this.port}`);
      if (req.method === "GET" && url.pathname === "/health") {
        json(res, 200, {
          ok: true,
          sites: WEB_AI_SITES.map((s) => s.id),
          browser: await this.manager.browserReady(),
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/v1/models") {
        json(res, 200, {
          object: "list",
          data: WEB_AI_SITES.map((s) => ({
            id: `${s.id}-web`,
            object: "model",
            owned_by: "reasonix-webai",
          })),
        });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/web/status") {
        json(res, 200, this.manager.state(url.searchParams.get("site") ?? "doubao"));
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/web/send") {
        const body = JSON.parse(await readBody(req)) as {
          site?: string;
          prompt?: string;
          mode?: "chat" | "cloud";
          fresh?: boolean;
          taskName?: string;
        };
        if (!body.prompt?.trim()) {
          json(res, 400, { error: { message: "prompt is required", kind: "input" } });
          return;
        }
        const result = await this.manager.send({
          site: body.site ?? "doubao",
          prompt: body.prompt,
          mode: body.mode,
          fresh: body.fresh,
          taskName: body.taskName,
        });
        json(res, 200, result);
        return;
      }
      if (req.method === "POST" && url.pathname === "/v1/chat/completions") {
        const body = JSON.parse(await readBody(req)) as {
          model?: string;
          messages?: unknown;
          stream?: boolean;
          user?: string;
        };
        const site = modelToSite(body.model ?? "doubao-web") ?? "doubao";
        const prompt = lastUserText(body.messages);
        if (!prompt.trim()) {
          json(res, 400, { error: { message: "no user message", kind: "input" } });
          return;
        }
        const result = await this.manager.send({ site, prompt, taskName: body.user });
        const id = `chatcmpl-webai-${Date.now()}`;
        if (body.stream) {
          res.writeHead(200, {
            "content-type": "text/event-stream; charset=utf-8",
            "cache-control": "no-cache",
          });
          const chunk = {
            id,
            object: "chat.completion.chunk",
            created: Math.floor(Date.now() / 1000),
            model: body.model ?? `${site}-web`,
            choices: [
              { index: 0, delta: { role: "assistant", content: result.text }, finish_reason: null },
            ],
          };
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
          res.write(
            `data: ${JSON.stringify({ ...chunk, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`,
          );
          res.write("data: [DONE]\n\n");
          res.end();
          return;
        }
        json(res, 200, {
          id,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: body.model ?? `${site}-web`,
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: result.text },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          reasonix: {
            site,
            mode: result.mode,
            files: result.files,
            taskKey: result.taskKey,
            elapsedMs: result.elapsedMs,
          },
        });
        return;
      }
      json(res, 404, { error: { message: "not found", kind: "route" } });
    } catch (err) {
      json(res, 503, { error: { message: (err as Error).message, kind: "webai" } });
    }
  }
}
