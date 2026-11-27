import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { detectCheckSteps, formatCheckReport, runCheckStep } from "../src/code/local-check.js";

describe("local check gate", () => {
  let tmp: string;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "reasonix-check-"));
  });

  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  function writePkg(scripts: Record<string, string>): void {
    writeFileSync(join(tmp, "package.json"), JSON.stringify({ name: "x", scripts }));
  }

  it("detects only the three wired scripts", () => {
    writePkg({ typecheck: "tsc --noEmit", lint: "biome check .", test: "vitest", build: "tsup" });
    expect(detectCheckSteps(tmp).map((s) => s.name)).toEqual(["typecheck", "lint", "test"]);
    expect(detectCheckSteps(tmp, ["lint"]).map((s) => s.name)).toEqual(["lint"]);
  });

  it("returns nothing without package.json or without the scripts", () => {
    expect(detectCheckSteps(tmp)).toEqual([]);
    writePkg({ dev: "vite" });
    expect(detectCheckSteps(tmp)).toEqual([]);
  });

  it("uses the repo's package manager (pnpm lock wins over npm)", () => {
    writePkg({ lint: "biome check ." });
    writeFileSync(join(tmp, "pnpm-lock.yaml"), "lockfileVersion: 9\n");
    expect(detectCheckSteps(tmp)[0]?.command).toBe("pnpm");
  });

  it("runs a green script and a red script without touching the model", async () => {
    writePkg({
      typecheck: 'node -e "process.exit(0)"',
      lint: "node -e \"console.error('boom: 2 problems'); process.exit(1)\"",
    });
    const steps = detectCheckSteps(tmp);
    const green = await runCheckStep(tmp, steps[0]!);
    const red = await runCheckStep(tmp, steps[1]!);
    expect(green.ok).toBe(true);
    expect(red.ok).toBe(false);
    expect(red.code).toBe(1);
    expect(red.tail).toContain("boom");
    const report = formatCheckReport([green, red]);
    expect(report).toMatch(/✓ typecheck/);
    expect(report).toMatch(/✗ lint/);
    expect(report).toContain("lint tail");
  }, 20_000);
});
