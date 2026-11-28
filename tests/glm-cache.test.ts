import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GlmAssistant } from "../src/glm/assistant.js";
import type { GlmClient } from "../src/glm/client.js";

let root = "";
let cache = "";
let calls = 0;
const fakeClient = {
  configured: true,
  chat: async () => {
    calls += 1;
    return JSON.stringify({ files: [{ path: "src/loop.ts", why: "主循环" }] });
  },
};

describe("GLM assistant cache", () => {
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "glm-root-"));
    cache = mkdtempSync(join(tmpdir(), "glm-cache-"));
    process.env.REASONIX_GLM_CACHE_DIR = cache;
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src", "loop.ts"), "// token loop\nconst x = 1;\n", "utf8");
    writeFileSync(join(root, "README.md"), "# budget token\n", "utf8");
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(cache, { recursive: true, force: true });
    process.env.REASONIX_GLM_CACHE_DIR = undefined;
  });
  it("没 key 时本地粗筛，0 次 GLM 调用", async () => {
    let calls = 0;
    const a = new GlmAssistant({
      configured: false,
      chat: async () => {
        calls += 1;
        return "{}";
      },
    } as unknown as GlmClient);
    const r = await a.findDocs("token loop", root);
    expect(r.cached).toBe(false);
    expect(calls).toBe(0);
    expect(r.candidates.length).toBeGreaterThan(0);
    const m = await a.fileMap(root);
    expect(calls).toBe(0);
    expect(m.raw).toContain("本地文件地图");
  });
  it("第一次调 GLM，第二次读缓存", async () => {
    const a = new GlmAssistant(fakeClient as unknown as GlmClient);
    expect((await a.findDocs("token loop", root)).cached).toBe(false);
    expect(calls).toBe(1);
    expect((await a.findDocs("token loop", root)).cached).toBe(true);
    expect(calls).toBe(1);
  });
});
