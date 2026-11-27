import { existsSync } from "node:fs";
import { join } from "node:path";
import { detectCheckSteps, formatCheckReport, runCheckStep } from "../../../../code/local-check.js";
import type { SlashHandler } from "../dispatch.js";

const KNOWN = ["typecheck", "lint", "test"] as const;

const check: SlashHandler = (args, _loop, ctx) => {
  const root = ctx.codeRoot ?? process.cwd();
  if (!existsSync(join(root, "package.json"))) {
    return { info: "no package.json here — nothing to run" };
  }
  const requested = args
    .map((a) => a.toLowerCase())
    .filter((a) => (KNOWN as readonly string[]).includes(a));
  const steps = detectCheckSteps(root, requested.length > 0 ? requested : undefined);
  if (steps.length === 0) {
    return {
      info: `no matching scripts in package.json (looked for ${KNOWN.join(" / ")}) — add one or pass /check typecheck`,
    };
  }
  void (async () => {
    const outcomes = [];
    for (const step of steps) outcomes.push(await runCheckStep(root, step));
    ctx.postInfo?.(formatCheckReport(outcomes));
  })();
  return {
    info: `running ${steps.map((s) => s.name).join(" + ")} locally — no model call, 0 tokens`,
  };
};

export const handlers: Record<string, SlashHandler> = { check };
