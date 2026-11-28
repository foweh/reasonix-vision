import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { commitDelegation } from "../src/delegation/commit.js";

function site(): Record<string, string> {
  return {
    "index.html":
      '<!doctype html><html><head><title>测试</title><link rel="stylesheet" href="styles.css"></head><body>x<script src="app.js"></script></body></html>',
    "styles.css": "body{}",
    "app.js": "console.log('ok')",
    "server.js":
      "const http=require('http');http.createServer((q,s)=>s.end('ok')).listen(process.env.PORT||3000)",
    "README.md": "运行：node server.js",
  };
}

function repoWithArtifacts(files: Record<string, string>): { root: string; dir: string } {
  const root = mkdtempSync(join(tmpdir(), "rx-commit-"));
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: root });
  execFileSync("git", ["config", "user.name", "test"], { cwd: root });
  const dir = join(root, "delegations", "demo");
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return { root, dir };
}

describe("delegation commit", () => {
  it("审查通过后只提交 delegation 目录", async () => {
    const { root, dir } = repoWithArtifacts(site());
    try {
      const r = await commitDelegation(root, dir);
      expect(r.ok).toBe(true);
      expect(r.commit).toBeTruthy();
      const show = execFileSync("git", ["show", "--name-only", "--format=", "HEAD"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(show).toContain("delegations/demo/index.html");
      expect(show).not.toContain("src/");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 20_000);

  it("审查不通过不产生提交", async () => {
    const { root, dir } = repoWithArtifacts({ "index.html": "<html><body>x</body></html>" });
    try {
      const r = await commitDelegation(root, dir);
      expect(r.ok).toBe(false);
      expect(r.reason).toContain("审查未通过");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
