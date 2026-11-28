/** Commit only a reviewed delegation directory. Never commits anything else. */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { relative } from "node:path";
import { reviewDelegation } from "./review.js";

export async function commitDelegation(
  rootDir: string,
  dir: string,
): Promise<{ ok: boolean; commit?: string; reason?: string }> {
  if (!existsSync(dir)) return { ok: false, reason: "产物目录不存在" };
  const rel = relative(rootDir, dir);
  if (!rel || rel.startsWith("..")) return { ok: false, reason: "产物目录不在仓库内" };
  const review = await reviewDelegation(dir);
  if (!review.passed) return { ok: false, reason: `审查未通过：${review.failures.join("；")}` };
  try {
    execFileSync("git", ["-C", rootDir, "add", "--", rel], { stdio: "pipe" });
    const status = execFileSync("git", ["-C", rootDir, "status", "--porcelain", "--", rel], {
      encoding: "utf8",
    });
    if (!status.trim()) return { ok: false, reason: "没有可提交的改动" };
    execFileSync(
      "git",
      ["-C", rootDir, "commit", "-m", `feat(delegation): 外包产物 ${rel} 审查通过`],
      {
        stdio: "pipe",
      },
    );
    const commit = execFileSync("git", ["-C", rootDir, "rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
    }).trim();
    return { ok: true, commit };
  } catch (err) {
    return { ok: false, reason: (err as Error).message.slice(0, 200) };
  }
}
