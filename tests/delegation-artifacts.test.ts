import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseDelegationArtifacts,
  parseDelegationCodeBlocks,
  writeDelegationArtifacts,
} from "../src/delegation/artifacts.js";

const REPLY = [
  "```index.html",
  "<!doctype html><html><head><title>生日</title></head><body>hi</body></html>",
  "```",
  "```styles.css",
  "body{margin:0}",
  "```",
  "```server.js",
  "const http=require('http');http.createServer((q,s)=>s.end('ok')).listen(process.env.PORT||3000)",
  "```",
  "```README.md",
  "运行：node server.js",
  "```",
].join("\n");

describe("delegation artifacts", () => {
  it("解析四个带文件名的代码块", () => {
    expect(parseDelegationArtifacts(REPLY).map((a) => a.path)).toEqual([
      "index.html",
      "styles.css",
      "server.js",
      "README.md",
    ]);
  });
  it("识别 language-index.html 这种文件类名", () => {
    const blocks = [
      { lang: "index.html", code: "<!doctype html><html><body>x</body></html>" },
      { lang: "styles.css", code: "body{}" },
      {
        lang: "server.js",
        code: "const http=require('http');http.createServer((q,s)=>s.end('ok')).listen(process.env.PORT||3000)",
      },
      { lang: "README.md", code: "运行：node server.js" },
    ];
    expect(parseDelegationCodeBlocks(blocks).map((a) => a.path)).toEqual([
      "index.html",
      "styles.css",
      "server.js",
      "README.md",
    ]);
  });
  it("按语言名补默认文件名", () => {
    const text = "```html\n<!doctype html><html><body>x</body></html>\n```\n```css\nbody{}\n```";
    expect(parseDelegationArtifacts(text).map((a) => a.path)).toEqual(["index.html", "styles.css"]);
  });
  it("无围栏但像 HTML 时兜底", () => {
    expect(parseDelegationArtifacts("<!doctype html><html><body>x</body></html>")[0]?.path).toBe(
      "index.html",
    );
  });
  it("拒绝路径穿越并在临时目录落盘", () => {
    expect(parseDelegationArtifacts("```../evil.html\nx\n```")).toEqual([]);
    const dir = mkdtempSync(join(tmpdir(), "rx-art-"));
    try {
      const w = writeDelegationArtifacts(dir, "demo", [
        { path: "index.html", content: "<!doctype html><html><body>x</body></html>" },
        { path: "styles.css", content: "body{}" },
      ]);
      expect(w.files.sort()).toEqual(["index.html", "styles.css"]);
      expect(readFileSync(join(w.dir, "index.html"), "utf8")).toContain("x");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
