/** Turn-level effort decision: either "close thinking" (off) or "cheap thinking" (low). No medium, no high. */

export type AutoEffort = "off" | "low";

/** Code / debugging signals. Hit any → low (thinking is worth it). */
const CODE_SIGNALS = [
  /```/,
  /报错|异常|堆栈|崩溃|失败|修一下|修好|重构|实现|编译|测试|部署/,
  /\b(error|exception|stack trace|traceback|fail|refactor|implement|compile|build|debug|fix|test|deploy|typescript|python|golang|rust)\b/i,
  /\.(ts|tsx|js|jsx|py|go|rs|c|cc|cpp|h|java|kt|json|yaml|toml|sh|md)\b/,
  /[A-Za-z]+\([^)]*\)\s*[;{]/, // function-ish call / block
  /^\s*(cd|git|npm|pnpm|yarn|cargo|go |python|node|bash|curl|docker)\b/m,
];

/** Pure chat / lookup signals. Short and no code signal → off. */
const CHAT_HINTS = /^(在吗|你好|hi|hello|谢谢|收到|好的|ok|嗯|对|是的|继续|再说一遍)$/i;

function looksLikeCode(text: string): boolean {
  return CODE_SIGNALS.some((re) => re.test(text));
}

/**
 * Fully automatic: the caller never picks a level.
 * - short greetings / one-line questions → off (no reasoning at all)
 * - anything code-ish, long, or task-shaped → low
 */
export function classifyEffort(text: string): AutoEffort {
  const t = text.trim();
  if (!t) return "off";
  if (CHAT_HINTS.test(t)) return "off";
  if (looksLikeCode(t)) return "low";
  if (t.length >= 120) return "low";
  if (/[?？]/.test(t) && t.length <= 60) return "off";
  if (t.split(/\n/).length >= 3) return "low";
  return "off";
}

/**
 * Env kill switch: `REASONIX_AUTO_EFFORT=0` restores the old manual picker.
 * Under vitest the auto picker is off unless explicitly forced on, so existing
 * loop tests keep asserting the exact payload they were written for; the
 * classifier itself is unit-tested directly.
 */
export function autoEffortEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.REASONIX_AUTO_EFFORT === "0") return false;
  if (env.VITEST && env.REASONIX_AUTO_EFFORT !== "1") return false;
  return true;
}
