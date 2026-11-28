import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { reviewDelegation } from "../src/delegation/review.js";

const HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>生日快乐</title><link rel="stylesheet" href="styles.css"></head>
<body><h1>生日快乐</h1><p id="msg"></p><script src="app.js"></script></body></html>`;
const CSS = "body{margin:0;font-family:sans-serif}";
const APP = "document.getElementById('msg').textContent='happy birthday';";
const SERVER = `const http=require('http');const fs=require('fs');const path=require('path');
const port=process.env.PORT||3000;
http.createServer((req,res)=>{
  if(req.url==='/health'){res.writeHead(200,{'content-type':'application/json'});res.end('{"ok":true}');return}
  res.writeHead(200,{'content-type':'text/html'});res.end(fs.readFileSync(path.join(__dirname,'index.html')));
}).listen(port);`;
const README = "运行：node server.js，然后访问 http://localhost:3000";

function fixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "rx-review-"));
  writeFileSync(join(dir, "index.html"), HTML);
  writeFileSync(join(dir, "styles.css"), CSS);
  writeFileSync(join(dir, "app.js"), APP);
  writeFileSync(join(dir, "server.js"), SERVER);
  writeFileSync(join(dir, "README.md"), README);
  return dir;
}

describe("delegation review", () => {
  it("完整产物 6 项通过，后端真的能 200", async () => {
    const dir = fixture();
    try {
      const r = await reviewDelegation(dir);
      expect(r.checks.map((c) => c.name)).toEqual([
        "html",
        "css",
        "js",
        "server",
        "readme",
        "security",
      ]);
      expect(r.failures).toEqual([]);
      expect(r.passed).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
    }
  }, 20_000);

  it("外链脚本会被挡下", async () => {
    const dir = fixture();
    try {
      writeFileSync(
        join(dir, "index.html"),
        HTML.replace("app.js", "https://cdn.example.com/app.js"),
      );
      const r = await reviewDelegation(dir);
      expect(r.passed).toBe(false);
      expect(r.failures.join(" ")).toContain("外链");
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
    }
  }, 20_000);

  it("缺 server.js 直接失败，不冒充前后端", async () => {
    const dir = fixture();
    try {
      rmSync(join(dir, "server.js"));
      const r = await reviewDelegation(dir);
      expect(r.failures.join(" ")).toContain("server.js");
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 });
    }
  }, 20_000);
});
