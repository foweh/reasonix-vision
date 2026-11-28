import { describe, expect, it } from "vitest";
import { WEB_AI_SITES, getSite } from "../src/webai/sites.js";

describe("webai sites (R21)", () => {
  it("六个平台齐全", () => {
    expect(WEB_AI_SITES.map((s) => s.id)).toEqual([
      "doubao",
      "kimi",
      "qwen",
      "deepseek",
      "glm",
      "yuanbao",
    ]);
    for (const s of WEB_AI_SITES) {
      expect(s.homeUrl).toMatch(/^https:/);
      expect(s.inputSelectors.length).toBeGreaterThan(0);
      expect(s.replySelectors.length).toBeGreaterThan(0);
      expect(s.captchaHints.length).toBeGreaterThan(0);
    }
  });
  it("豆包有工作任务/云电脑入口", () => {
    expect(getSite("doubao")?.supportsCloud).toBe(true);
    expect(getSite("doubao")?.cloudEntryLabels).toContain("新工作任务");
    expect(getSite("doubao")?.cloudInputSelectors?.length).toBeGreaterThan(0);
  });
});
