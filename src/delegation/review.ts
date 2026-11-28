/** Local acceptance checks for a delegated site. No model call, no external network. */

import { spawn, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./artifacts.js";
import type { DelegationCheck, DelegationReview } from "./types.js";

function read(dir: string, rel: string): string {
  return readFileSync(join(dir, rel), "utf8");
}

function htmlCheck(dir: string, files: string[]): DelegationCheck {
  const html = files.find((f) => f.endsWith(".html"));
  if (!html) return { name: "html", ok: false, detail: "没有 .html 文件" };
  const body = read(dir, html);
  const hasDoctype = /<!doctype\s+html/i.test(body);
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1]?.trim() ?? "";
  const hasBody = /<body[\s>]/i.test(body);
  const ok = hasDoctype && Boolean(title) && hasBody;
  return {
    name: "html",
    ok,
    detail: ok ? `${html} · title=${title.slice(0, 40)}` : `${html} 缺 doctype/title/body`,
  };
}

function cssCheck(dir: string, files: string[]): DelegationCheck {
  const html = files.find((f) => f.endsWith(".html"));
  const htmlText = html ? read(dir, html) : "";
  const hasInline = /<style[\s>]/i.test(htmlText);
  const css = files.find((f) => f.endsWith(".css"));
  if (!css) {
    return {
      name: "css",
      ok: hasInline,
      detail: hasInline ? "HTML 内联样式" : "没有 CSS（也没有内联样式）",
    };
  }
  const linked = new RegExp(
    `href=["'][^"']*${css.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    "i",
  ).test(htmlText);
  return {
    name: "css",
    ok: linked || hasInline,
    detail: linked ? `${css} 已引用` : `${css} 未被 HTML 引用`,
  };
}

function jsCheck(dir: string, files: string[]): DelegationCheck {
  const scripts = files.filter((f) => /\.(?:js|mjs)$/.test(f));
  if (!scripts.length) return { name: "js", ok: false, detail: "没有 .js/.mjs 文件" };
  for (const file of scripts) {
    const res = spawnSync(process.execPath, ["--check", join(dir, file)], { encoding: "utf8" });
    if (res.status !== 0)
      return {
        name: "js",
        ok: false,
        detail: `${file}: ${(res.stderr || "语法错误").trim().slice(0, 120)}`,
      };
  }
  return { name: "js", ok: true, detail: `${scripts.length} 个脚本 node --check 通过` };
}

/** Kill a child and wait for it to actually exit — Windows keeps files locked until then. */
async function stopProcess(proc: ChildProcess): Promise<void> {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  await new Promise<void>((resolveExit) => {
    const timer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      resolveExit();
    }, 3_000);
    proc.once("exit", () => {
      clearTimeout(timer);
      resolveExit();
    });
    proc.once("error", () => {
      clearTimeout(timer);
      resolveExit();
    });
    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(timer);
      resolveExit();
    }
  });
}

async function serverCheck(dir: string, files: string[]): Promise<DelegationCheck> {
  const server = files.find((f) => f === "server.js" || f.endsWith("/server.js"));
  if (!server) return { name: "server", ok: false, detail: "没有 server.js（无法验收后端）" };
  const port = 18000 + Math.floor(Math.random() * 1000);
  const proc = spawn(process.execPath, [server], {
    cwd: dir,
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore",
  });
  const deadline = Date.now() + 10_000;
  let last = "";
  try {
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 300));
      for (const path of ["/health", "/"]) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}${path}`, {
            signal: AbortSignal.timeout(1500),
          });
          if (res.status === 200)
            return { name: "server", ok: true, detail: `GET ${path} 200（port ${port}）` };
          last = `GET ${path} ${res.status}`;
        } catch (err) {
          last = (err as Error).message;
        }
      }
    }
    return { name: "server", ok: false, detail: `10 秒内没有 200：${last.slice(0, 100)}` };
  } finally {
    await stopProcess(proc);
  }
}

function readmeCheck(dir: string, files: string[]): DelegationCheck {
  const readme = files.find((f) => /^readme(\.md|\.txt)?$/i.test(f));
  if (!readme) return { name: "readme", ok: false, detail: "没有 README" };
  const body = read(dir, readme);
  const hasRun = /node\s+server\.js|npm\s+(?:run|start)|pnpm|yarn|python\s+-m/i.test(body);
  return {
    name: "readme",
    ok: hasRun,
    detail: hasRun ? `${readme} 有运行命令` : `${readme} 没有运行命令`,
  };
}

function securityCheck(dir: string, files: string[]): DelegationCheck {
  const bad: string[] = [];
  for (const file of files.filter((f) => /\.(?:html|css)$/.test(f))) {
    const body = read(dir, file);
    if (/<script[^>]+src=["']https?:\/\//i.test(body)) bad.push(`${file}: 外链脚本`);
    if (/<link[^>]+href=["']https?:\/\//i.test(body)) bad.push(`${file}: 外链样式`);
    if (/@import\s+url\(\s*["']?https?:\/\//i.test(body)) bad.push(`${file}: 外链 @import`);
  }
  return {
    name: "security",
    ok: bad.length === 0,
    detail: bad.length ? bad.join("；") : "无外链 CDN/脚本",
  };
}

export async function reviewDelegation(dir: string): Promise<DelegationReview> {
  const files = existsSync(dir) ? listFiles(dir) : [];
  const checks: DelegationCheck[] = [
    htmlCheck(dir, files),
    cssCheck(dir, files),
    jsCheck(dir, files),
    await serverCheck(dir, files),
    readmeCheck(dir, files),
    securityCheck(dir, files),
  ];
  const failures = checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
  return { passed: failures.length === 0, checks, failures, dir };
}
