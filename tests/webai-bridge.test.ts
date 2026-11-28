import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebAiBridge } from "../src/webai/bridge.js";
import type { WebAiManager } from "../src/webai/session.js";

const fake = {
  browserReady: async () => true,
  state: (site: string) => ({ site, status: "logged_in", detail: "ok", updatedAt: "" }),
  send: async ({ site, prompt }: { site: string; prompt: string }) => ({
    site,
    mode: "chat" as const,
    taskKey: `${site}:chat`,
    text: `WEB:${prompt}`,
    files: [],
    elapsedMs: 1,
  }),
};
const bridge = new WebAiBridge(fake as unknown as WebAiManager, { port: 19417 });

describe("webai bridge", () => {
  beforeAll(async () => {
    await bridge.start();
  });
  afterAll(async () => {
    await bridge.stop();
  });
  it("OpenAI 兼容且 usage 全 0", async () => {
    const r = await fetch("http://127.0.0.1:19417/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: "doubao-web", messages: [{ role: "user", content: "你好" }] }),
    });
    expect(r.status).toBe(200);
    const data = (await r.json()) as any;
    expect(data.choices[0].message.content).toBe("WEB:你好");
    expect(data.usage.total_tokens).toBe(0);
    expect(data.reasonix.site).toBe("doubao");
  });
  it("缺 prompt 可读错误", async () => {
    const r = await fetch("http://127.0.0.1:19417/api/web/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ site: "doubao" }),
    });
    expect(r.status).toBe(400);
    const data = (await r.json()) as any;
    expect(data.error.kind).toBe("input");
  });
});
