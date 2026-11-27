import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DAILY_TOKEN_CAP, addTokens, dailyVerdict, readLedger } from "../src/cost/daily-budget.js";

function tmpLedger(): string {
  return join(mkdtempSync(join(tmpdir(), "reasonix-ledger-")), "daily.json");
}

describe("daily token ledger", () => {
  it("accumulates and persists", () => {
    const p = tmpLedger();
    addTokens(1000, p, new Date("2026-11-27T10:00:00"));
    addTokens(500, p, new Date("2026-11-27T10:05:00"));
    expect(readLedger(p, new Date("2026-11-27T11:00:00")).tokens).toBe(1500);
    expect(JSON.parse(readFileSync(p, "utf8")).tokens).toBe(1500);
  });

  it("resets on a new local day", () => {
    const p = tmpLedger();
    addTokens(9000, p, new Date("2026-11-27T23:00:00"));
    expect(readLedger(p, new Date("2026-11-28T00:10:00")).tokens).toBe(0);
  });

  it("passes, then forces off at 80%, then stops at 100%", () => {
    const p = tmpLedger();
    expect(dailyVerdict(p)).toBe("pass");
    addTokens(DAILY_TOKEN_CAP * 0.8, p);
    expect(dailyVerdict(p)).toBe("off");
    addTokens(DAILY_TOKEN_CAP * 0.2, p);
    expect(dailyVerdict(p)).toBe("stop");
  });

  it("survives a corrupt ledger file", () => {
    const p = tmpLedger();
    require("node:fs").writeFileSync(p, "{not json");
    expect(readLedger(p).tokens).toBe(0);
    expect(dailyVerdict(p)).toBe("pass");
  });
});
