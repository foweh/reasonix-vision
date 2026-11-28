/** Minimal LSP stdio client: initialize, didOpen, and the three read-only nav requests. */

import { spawn, spawnSync } from "node:child_process";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface LspServerSpec {
  command: string;
  args: string[];
  languageId: string;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface LspLocation {
  uri: string;
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
}

const EXT_MAP: Record<string, { command: string; args: string[]; languageId: string }> = {
  ".ts": { command: "typescript-language-server", args: ["--stdio"], languageId: "typescript" },
  ".tsx": {
    command: "typescript-language-server",
    args: ["--stdio"],
    languageId: "typescriptreact",
  },
  ".mts": { command: "typescript-language-server", args: ["--stdio"], languageId: "typescript" },
  ".cts": { command: "typescript-language-server", args: ["--stdio"], languageId: "typescript" },
  ".js": { command: "typescript-language-server", args: ["--stdio"], languageId: "javascript" },
  ".jsx": {
    command: "typescript-language-server",
    args: ["--stdio"],
    languageId: "javascriptreact",
  },
  ".mjs": { command: "typescript-language-server", args: ["--stdio"], languageId: "javascript" },
  ".cjs": { command: "typescript-language-server", args: ["--stdio"], languageId: "javascript" },
  ".py": { command: "pyright-langserver", args: ["--stdio"], languageId: "python" },
  ".go": { command: "gopls", args: [], languageId: "go" },
  ".rs": { command: "rust-analyzer", args: [], languageId: "rust" },
  ".c": { command: "clangd", args: [], languageId: "c" },
  ".h": { command: "clangd", args: [], languageId: "c" },
  ".cpp": { command: "clangd", args: [], languageId: "cpp" },
  ".cc": { command: "clangd", args: [], languageId: "cpp" },
  ".hpp": { command: "clangd", args: [], languageId: "cpp" },
};

function onPath(command: string): boolean {
  if (command.includes("/") || command.includes("\\")) return existsSync(command);
  const probe = process.platform === "win32" ? "where" : "which";
  return spawnSync(probe, [command], { stdio: "ignore" }).status === 0;
}

/** Env override (`REASONIX_LSP_SERVER="cmd arg…"`) is what tests and odd toolchains use. */

/** True when at least one language server is actually installed (or explicitly overridden). */
export function hasLanguageServer(): boolean {
  if (process.env.REASONIX_LSP_SERVER?.trim()) return true;
  return Object.values(EXT_MAP).some((spec) => onPath(spec.command));
}

export function resolveServer(filePath: string): LspServerSpec | { error: string } {
  const ext = extname(filePath).toLowerCase();
  const env = process.env.REASONIX_LSP_SERVER?.trim();
  if (env) {
    const [command, ...args] = env.split(/\s+/);
    const languageId =
      process.env.REASONIX_LSP_LANG?.trim() || EXT_MAP[ext]?.languageId || "plaintext";
    return { command: command!, args, languageId };
  }
  const known = EXT_MAP[ext];
  if (!known)
    return { error: `no language server mapping for '${ext}' (TS/JS/Py/Go/Rust/C/C++ only)` };
  if (!onPath(known.command)) {
    return {
      error: `'${known.command}' not on PATH — install it (e.g. npm i -g typescript-language-server typescript) or set REASONIX_LSP_SERVER`,
    };
  }
  return known;
}

export class LspClient {
  private child: ChildProcessWithoutNullStreams | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private opened = new Map<string, number>();
  private initialized = false;
  private dead: string | null = null;

  constructor(
    private readonly rootDir: string,
    private readonly spec: LspServerSpec,
  ) {}

  private ensureStarted(): void {
    if (this.child || this.dead) return;
    const child = spawn(this.spec.command, this.spec.args, {
      cwd: this.rootDir,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    child.stdout.on("data", (chunk: Buffer) => this.onData(chunk));
    child.stderr.on("data", () => {
      /* server logs are noise; keep the pipe drained */
    });
    child.on("exit", (code) => {
      this.dead = `language server exited (code ${code ?? "?"})`;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(this.dead));
      }
      this.pending.clear();
    });
    process.once("exit", () => {
      try {
        child.kill();
      } catch {
        /* already gone */
      }
    });
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd < 0) return;
      const header = this.buffer.subarray(0, headerEnd).toString("ascii");
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.subarray(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (this.buffer.length < bodyStart + length) return;
      const body = this.buffer.subarray(bodyStart, bodyStart + length).toString("utf8");
      this.buffer = this.buffer.subarray(bodyStart + length);
      try {
        this.dispatch(JSON.parse(body));
      } catch {
        /* malformed frame — skip it rather than killing the session */
      }
    }
  }

  private dispatch(msg: { id?: number; result?: unknown; error?: { message?: string } }): void {
    if (typeof msg.id !== "number") return;
    const pending = this.pending.get(msg.id);
    if (!pending) return;
    this.pending.delete(msg.id);
    clearTimeout(pending.timer);
    if (msg.error) pending.reject(new Error(msg.error.message ?? "lsp error"));
    else pending.resolve(msg.result);
  }

  private write(payload: object): void {
    if (!this.child) return;
    const body = JSON.stringify({ jsonrpc: "2.0", ...payload });
    this.child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  }

  private request(method: string, params: object, timeoutMs: number): Promise<unknown> {
    this.ensureStarted();
    if (!this.child) return Promise.reject(new Error(this.dead ?? "language server unavailable"));
    const id = this.nextId++;
    const body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
    this.child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
    return new Promise((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectPromise(new Error(`${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer });
    });
  }

  private notify(method: string, params: object): void {
    this.write({ method, params });
  }

  async init(timeoutMs = 15_000): Promise<void> {
    if (this.initialized) return;
    this.ensureStarted();
    await this.request(
      "initialize",
      {
        processId: process.pid,
        rootUri: pathToFileURL(this.rootDir).toString(),
        capabilities: { textDocument: { hover: { contentFormat: ["markdown", "plaintext"] } } },
        workspaceFolders: null,
      },
      timeoutMs,
    );
    this.notify("initialized", {});
    this.initialized = true;
  }

  private openDoc(filePath: string): void {
    const uri = pathToFileURL(filePath).toString();
    if (this.opened.has(uri)) return;
    const text = readFileSync(filePath, "utf8");
    this.notify("textDocument/didOpen", {
      textDocument: { uri, languageId: this.spec.languageId, version: 1, text },
    });
    this.opened.set(uri, 1);
  }

  async goToDefinition(args: NavArgs): Promise<LspLocation[]> {
    await this.prepare(args.file);
    const result = (await this.request(
      "textDocument/definition",
      {
        textDocument: { uri: pathToFileURL(args.file).toString() },
        position: { line: args.line, character: args.character },
      },
      30_000,
    )) as LspLocation | LspLocation[] | null;
    return normalizeLocations(result);
  }

  async findReferences(args: NavArgs): Promise<LspLocation[]> {
    await this.prepare(args.file);
    const result = (await this.request(
      "textDocument/references",
      {
        textDocument: { uri: pathToFileURL(args.file).toString() },
        position: { line: args.line, character: args.character },
        context: { includeDeclaration: true },
      },
      30_000,
    )) as LspLocation[] | null;
    return normalizeLocations(result);
  }

  async hover(args: NavArgs): Promise<string | null> {
    await this.prepare(args.file);
    const result = (await this.request(
      "textDocument/hover",
      {
        textDocument: { uri: pathToFileURL(args.file).toString() },
        position: { line: args.line, character: args.character },
      },
      30_000,
    )) as { contents?: unknown } | null;
    return result?.contents ? flattenHover(result.contents) : null;
  }

  private async prepare(filePath: string): Promise<void> {
    await this.init();
    this.openDoc(filePath);
  }

  async dispose(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (!child) return;
    try {
      const shutdown = JSON.stringify({ jsonrpc: "2.0", method: "shutdown", params: {} });
      child.stdin.write(`Content-Length: ${Buffer.byteLength(shutdown)}\r\n\r\n${shutdown}`);
      const exit = JSON.stringify({ jsonrpc: "2.0", method: "exit" });
      child.stdin.write(`Content-Length: ${Buffer.byteLength(exit)}\r\n\r\n${exit}`);
    } catch {
      /* stdin already closed */
    }
    if (child.exitCode !== null || child.signalCode !== null) return;
    // Windows 上进程退出后仍会短暂占用 cwd/临时文件；等它真正退出再返回。
    const exited = new Promise<void>((resolveExit) => {
      const timer = setTimeout(resolveExit, 3_000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolveExit();
      });
      child.once("error", () => {
        clearTimeout(timer);
        resolveExit();
      });
    });
    try {
      child.kill();
    } catch {
      /* already gone */
    }
    await exited;
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill("SIGKILL");
      } catch {
        /* best effort */
      }
    }
  }
}

export interface NavArgs {
  /** Absolute path. */
  file: string;
  /** 0-based, LSP-native; the tool converts from 1-based input. */
  line: number;
  character: number;
}

function normalizeLocations(result: LspLocation | LspLocation[] | null): LspLocation[] {
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

function flattenHover(contents: unknown): string {
  if (typeof contents === "string") return contents;
  if (Array.isArray(contents)) return contents.map((c) => flattenHover(c)).join("\n\n");
  if (contents && typeof contents === "object") {
    const rec = contents as { value?: string; language?: string; kind?: string };
    if (rec.value) return rec.value;
  }
  return "";
}

const cache = new Map<string, LspClient>();

/** One server per (root, command) — nav calls within a session reuse it. */
export function clientFor(rootDir: string, spec: LspServerSpec): LspClient {
  const root = resolve(rootDir);
  const key = `${root}::${spec.command}`;
  let client = cache.get(key);
  if (!client) {
    client = new LspClient(root, spec);
    cache.set(key, client);
  }
  return client;
}

export async function disposeAllLspClients(): Promise<void> {
  const clients = [...cache.values()];
  cache.clear();
  await Promise.all(clients.map((client) => client.dispose()));
}
