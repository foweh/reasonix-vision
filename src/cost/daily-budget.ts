/** Daily token ledger: 120k/day cap, 80% auto-closes thinking, 100% refuses the turn. */

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { atomicWriteSync } from "../core/atomic-write.js";

export const DAILY_TOKEN_CAP = 120_000;
export const DAILY_TOKEN_SOFT = 0.8;

export interface DailyLedger {
  date: string;
  tokens: number;
}

export type DailyVerdict = "pass" | "off" | "stop";

export function ledgerPath(): string {
  return join(homedir(), ".reasonix", "daily-tokens.json");
}

/** Local date (not UTC) so "today" means the user's today. */
export function today(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = `${now.getMonth() + 1}`.padStart(2, "0");
  const d = `${now.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function readLedger(path: string = ledgerPath(), now: Date = new Date()): DailyLedger {
  try {
    if (existsSync(path)) {
      const raw = JSON.parse(readFileSync(path, "utf8")) as Partial<DailyLedger>;
      if (raw.date === today(now) && typeof raw.tokens === "number" && raw.tokens >= 0) {
        return { date: raw.date, tokens: raw.tokens };
      }
    }
  } catch {
    /* a corrupt ledger must not block the turn — start fresh */
  }
  return { date: today(now), tokens: 0 };
}

/** Tests never touch the real ledger; they pass an explicit temp path instead. */
function readonlyInTests(path?: string): boolean {
  return path === undefined && Boolean(process.env.VITEST);
}

export function addTokens(
  n: number,
  path: string = ledgerPath(),
  now: Date = new Date(),
): DailyLedger {
  if (readonlyInTests(path === ledgerPath() ? undefined : path)) return readLedger(path, now);
  const cur = readLedger(path, now);
  const next: DailyLedger = { date: cur.date, tokens: cur.tokens + Math.max(0, Math.round(n)) };
  try {
    mkdirSync(dirname(path), { recursive: true });
    atomicWriteSync(path, JSON.stringify(next), `${path}.${process.pid}.tmp`);
  } catch {
    /* ledger is advisory; never fail a turn over it */
  }
  return next;
}

/** Gate before a turn: hard stop at cap, force `off` once past the soft line. */
export function dailyVerdict(path: string = ledgerPath(), now: Date = new Date()): DailyVerdict {
  if (readonlyInTests(path === ledgerPath() ? undefined : path)) return "pass";
  const l = readLedger(path, now);
  if (l.tokens >= DAILY_TOKEN_CAP) return "stop";
  if (l.tokens >= DAILY_TOKEN_CAP * DAILY_TOKEN_SOFT) return "off";
  return "pass";
}
