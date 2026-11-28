import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { disposeAllLspClients } from "../src/lsp/client.js";
import { ToolRegistry } from "../src/tools.js";
import { registerLspTools } from "../src/tools/lsp.js";

/** Speaks just enough LSP over stdio to exercise the client: initialize, open, nav. */
const FAKE_SERVER = `
let buf = Buffer.alloc(0);
const send = (obj) => {
  const body = JSON.stringify(obj);
  process.stdout.write("Content-Length: " + Buffer.byteLength(body) + "\\r\\n\\r\\n" + body);
};
process.stdin.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  while (true) {
    const end = buf.indexOf("\\r\\n\\r\\n");
    if (end < 0) return;
    const header = buf.subarray(0, end).toString();
    const len = Number(/content-length:\\s*(\\d+)/i.exec(header)[1]);
    const start = end + 4;
    if (buf.length < start + len) return;
    const msg = JSON.parse(buf.subarray(start, start + len).toString());
    buf = buf.subarray(start + len);
    if (msg.id === undefined) continue;
    if (msg.method === "initialize") {
      send({ jsonrpc: "2.0", id: msg.id, result: { capabilities: {} } });
    } else if (msg.method === "textDocument/definition") {
      send({ jsonrpc: "2.0", id: msg.id, result: { uri: msg.params.textDocument.uri, range: { start: { line: 1, character: 4 }, end: { line: 1, character: 7 } } } });
    } else if (msg.method === "textDocument/references") {
      send({ jsonrpc: "2.0", id: msg.id, result: [
        { uri: msg.params.textDocument.uri, range: { start: { line: 1, character: 4 }, end: { line: 1, character: 7 } } },
        { uri: "file:///other.ts", range: { start: { line: 9, character: 0 }, end: { line: 9, character: 3 } } },
      ] });
    } else if (msg.method === "textDocument/hover") {
      send({ jsonrpc: "2.0", id: msg.id, result: { contents: { kind: "markdown", value: "const add: (a: number, b: number) => number" } } });
    } else {
      send({ jsonrpc: "2.0", id: msg.id, result: null });
    }
  }
});
`;

describe("code_nav tool", () => {
  let tmp: string;
  let registry: ToolRegistry;
  const saved = process.env.REASONIX_LSP_SERVER;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "reasonix-lsp-"));
    writeFileSync(
      join(tmp, "src.ts"),
      "export function add(a: number, b: number) {\n  return a + b;\n}\n",
    );
    const server = join(tmp, "fake-lsp.cjs");
    writeFileSync(server, FAKE_SERVER);
    process.env.REASONIX_LSP_SERVER = `${process.execPath} ${server}`;
    process.env.REASONIX_LSP_LANG = "typescript";
    registry = new ToolRegistry();
    registerLspTools(registry, { rootDir: tmp });
  });

  afterEach(async () => {
    await disposeAllLspClients();
    if (saved === undefined) Reflect.deleteProperty(process.env, "REASONIX_LSP_SERVER");
    else process.env.REASONIX_LSP_SERVER = saved;
    Reflect.deleteProperty(process.env, "REASONIX_LSP_LANG");
    // Windows 会短暂锁定刚退出的子进程目录，重试几轮再放弃。
    rmSync(tmp, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
  });

  it("resolves a definition as 1-based path:line:col", async () => {
    const raw = await registry.dispatch(
      "code_nav",
      JSON.stringify({ operation: "definition", file_path: "src.ts", line: 2, character: 5 }),
    );
    const parsed = JSON.parse(raw) as {
      count: number;
      files: Array<{ path: string; hits: string[] }>;
    };
    expect(parsed.count).toBe(1);
    expect(parsed.files[0]?.path).toBe("src.ts");
    expect(parsed.files[0]?.hits).toEqual(["2:5"]);
  });

  it("groups references per file and keeps absolute paths outside the root", async () => {
    const raw = await registry.dispatch(
      "code_nav",
      JSON.stringify({ operation: "references", file_path: "src.ts", line: 2, character: 5 }),
    );
    const parsed = JSON.parse(raw) as { files: Array<{ path: string; hits: string[] }> };
    expect(parsed.files).toHaveLength(2);
    expect(parsed.files[0]?.hits).toEqual(["2:5"]);
    expect(parsed.files[1]?.path).toBe("/other.ts");
    expect(parsed.files[1]?.hits).toEqual(["10:1"]);
  });

  it("returns hover markdown", async () => {
    const raw = await registry.dispatch(
      "code_nav",
      JSON.stringify({ operation: "hover", file_path: "src.ts", line: 2, character: 5 }),
    );
    const parsed = JSON.parse(raw) as { hover: string };
    expect(parsed.hover).toContain("const add");
  });

  it("rejects unknown files and bad coordinates without spawning a server", async () => {
    const missing = JSON.parse(
      await registry.dispatch(
        "code_nav",
        JSON.stringify({ operation: "definition", file_path: "nope.ts", line: 1, character: 1 }),
      ),
    ) as { error?: string };
    expect(missing.error).toMatch(/file not found/);
    const zero = JSON.parse(
      await registry.dispatch(
        "code_nav",
        JSON.stringify({ operation: "definition", file_path: "src.ts", line: 0, character: 0 }),
      ),
    ) as { error?: string };
    expect(zero.error).toMatch(/1-based/);
  });

  it("explains how to install a server when none is mapped or present", async () => {
    Reflect.deleteProperty(process.env, "REASONIX_LSP_SERVER");
    writeFileSync(join(tmp, "a.txt"), "hello\n");
    const raw = await registry.dispatch(
      "code_nav",
      JSON.stringify({ operation: "definition", file_path: "a.txt", line: 1, character: 1 }),
    );
    const parsed = JSON.parse(raw) as { error?: string };
    expect(parsed.error).toMatch(/no language server mapping/);
  });
});
