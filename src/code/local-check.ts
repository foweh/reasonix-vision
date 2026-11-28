/** Local quality gate: run the repo's own typecheck / lint / test scripts — zero model calls. */

import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface CheckStep {
  name: string;
  command: string;
  args: string[];
}

export interface CheckOutcome {
  name: string;
  ok: boolean;
  code: number | null;
  /** Short tail of combined output — the UI shows it; the model never sees it. */
  tail: string;
  ms: number;
}

const TAIL_LINES = 6;
const TAIL_CHARS = 700;

function packageManager(root: string): string {
  if (existsSync(join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(join(root, "yarn.lock"))) return "yarn";
  return "npm";
}

/** Only the three gates people actually wire up; unknown script names are ignored. */
export function detectCheckSteps(root: string, only?: readonly string[]): CheckStep[] {
  const pkgPath = join(root, "package.json");
  if (!existsSync(pkgPath)) return [];
  let pkg: { scripts?: Record<string, string> };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  } catch {
    return [];
  }
  const scripts = pkg.scripts ?? {};
  const pm = packageManager(root);
  const wanted = only && only.length > 0 ? only : ["typecheck", "lint", "test"];
  const steps: CheckStep[] = [];
  for (const name of wanted) {
    if (!scripts[name]) continue;
    const base = pm === "yarn" ? ["run", name] : ["run", name];
    steps.push({ name, command: pm, args: pm === "npm" ? ["run", name] : base });
  }
  return steps;
}

function tailOf(output: string): string {
  const lines = output.trimEnd().split("\n").slice(-TAIL_LINES);
  const text = lines.join("\n");
  return text.length > TAIL_CHARS ? text.slice(-TAIL_CHARS) : text;
}

export function runCheckStep(
  root: string,
  step: CheckStep,
  timeoutMs = 180_000,
): Promise<CheckOutcome> {
  const started = Date.now();
  return new Promise((resolvePromise) => {
    let output = "";
    let finished = false;
    // Windows 下 package manager 是 npm.cmd，直接 spawn 会 ENOENT；交给 shell 解析。
    const child = spawn(step.command, step.args, {
      cwd: root,
      env: process.env,
      shell: process.platform === "win32",
    });
    const done = (ok: boolean, code: number | null, note = ""): void => {
      if (finished) return;
      finished = true;
      resolvePromise({
        name: step.name,
        ok,
        code,
        tail: tailOf(`${output}\n${note}`),
        ms: Date.now() - started,
      });
    };
    child.stdout.on("data", (b: Buffer) => {
      output += b.toString();
    });
    child.stderr.on("data", (b: Buffer) => {
      output += b.toString();
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      done(false, null, `timed out after ${Math.round(timeoutMs / 1000)}s`);
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      done(false, null, err.message);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      done(code === 0, code);
    });
  });
}

export function formatCheckReport(outcomes: readonly CheckOutcome[]): string {
  const lines = outcomes.map((o) => {
    const mark = o.ok ? "✓" : "✗";
    const secs = (o.ms / 1000).toFixed(1);
    return `${mark} ${o.name}  ${secs}s${o.ok ? "" : ` (exit ${o.code ?? "?"})`}`;
  });
  const firstFail = outcomes.find((o) => !o.ok);
  lines.push(
    "",
    firstFail
      ? `${firstFail.name} tail:\n${firstFail.tail}`
      : "all local gates green — 0 tokens spent",
  );
  return lines.join("\n");
}
