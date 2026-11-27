import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GlmAssistant } from "../src/glm/assistant.js";
import type { GlmClient } from "../src/glm/client.js";

let root = ""; let cache = ""; let calls = 0;
const fakeClient = { configured: true, chat: async () => { calls += 1; return JSON.stringify({ files: [{ path: "src/loop.ts", why: "主循环" }] }); } };

describe("GLM assistant cache", () => {
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "glm-root-")); cache = mkdtempSync(join(tmpdir(), "glm-cache-"));
    process.env.REASONIX_GLM_CACHE_DIR = cache;
    mkdirSync(join(root, "src"), { recursive: true });
    writeFileSync(join(root, "src", "loop.ts"), "// token loop\nconst x = 1;\n", "utf8");
    writeFileSync(join(root, "README.md"), "# budget token\n", "utf8");
  });
  afterAll(() => { rmSync(root, { recursive: true, force: true }); rmSync(cache, { recursive: true, force: true }); delete process.env.REASONIX_GLM_CACHE_DIR; });
  it("第一次调 GLM，第二次读缓存", async () => {
    const a = new GlmAssistant(fakeClient as unknown as GlmClient);
    expect((await a.findDocs("token loop", root)).cached).toBe(false); expect(calls).toBe(1);
    expect((await a.findDocs("token loop", root)).cached).toBe(true); expect(calls).toBe(1);
  });
});
