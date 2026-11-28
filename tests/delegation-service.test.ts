import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DelegationService } from "../src/delegation/service.js";

const REPLY = [
  "```index.html",
  '<!doctype html><html><head><title>生日快乐</title><link rel="stylesheet" href="styles.css"></head><body>happy<script src="app.js"></script></body></html>',
  "```",
  "```styles.css",
  "body{margin:0}",
  "```",
  "```app.js",
  "console.log('ok')",
  "```",
  "```server.js",
  "const http=require('http');const fs=require('fs');const path=require('path');const port=process.env.PORT||3000;http.createServer((q,s)=>{if(q.url==='/health'){s.end('ok');return}s.end(fs.readFileSync(path.join(__dirname,'index.html')))}).listen(port)",
  "```",
  "```README.md",
  "运行：node server.js",
  "```",
].join("\n");

describe("delegation service", () => {
  it("简单任务走豆包、落盘并审查", async () => {
    const root = mkdtempSync(join(tmpdir(), "rx-svc-"));
    const calls: unknown[] = [];
    const fake = {
      send: async (arg: unknown) => {
        calls.push(arg);
        return { text: REPLY, files: [] };
      },
    };
    const svc = new DelegationService(fake as never);
    try {
      const r = await svc.delegate(root, "做个生日快乐的网站，给我代码");
      expect(r.mode).toBe("delegate");
      expect(r.files.sort()).toEqual([
        "README.md",
        "app.js",
        "index.html",
        "server.js",
        "styles.css",
      ]);
      expect(r.passed).toBe(true);
      expect(calls.length).toBe(1);
      expect((calls[0] as { mode: string }).mode).toBe("cloud");
      expect((calls[0] as { intent: string }).intent).toBe("task");
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
    }
  }, 20_000);

  it("复杂任务不发给豆包", async () => {
    const root = mkdtempSync(join(tmpdir(), "rx-svc-self-"));
    const fake = {
      send: async () => {
        throw new Error("不应该调用");
      },
    };
    const svc = new DelegationService(fake as never);
    try {
      const r = await svc.delegate(root, "改现有项目的登录页面");
      expect(r.mode).toBe("self");
      expect(r.reason).toContain("0.53");
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
    }
  });
});
