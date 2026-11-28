import { describe, expect, it } from "vitest";
import { jitterPoint, planHumanClick, typingDelayMs } from "../src/webai/human.js";

describe("webai human click (R20)", () => {
  it("落点随机抖动且不超出元素", () => {
    const p = jitterPoint(100, 100, 40, 20, () => 0.9);
    expect(p.x).toBeGreaterThan(100);
    expect(p.y).toBeGreaterThan(100);
    expect(Math.abs(p.x - 100)).toBeLessThanOrEqual(6);
    expect(Math.abs(p.y - 100)).toBeLessThanOrEqual(6);
  });
  it("点击计划含轨迹与延迟", () => {
    const plan = planHumanClick(50, 50, 30, 18, () => 0.5);
    expect(plan.points.length).toBeGreaterThanOrEqual(3);
    expect(plan.pressDelayMs).toBeGreaterThanOrEqual(50);
    expect(plan.pressDelayMs).toBeLessThanOrEqual(150);
    expect(plan.releaseDelayMs).toBeGreaterThanOrEqual(30);
    expect(plan.releaseDelayMs).toBeLessThanOrEqual(120);
  });
  it("逐字节奏 30–90ms", () => {
    const d = typingDelayMs(() => 0.5);
    expect(d).toBeGreaterThanOrEqual(30);
    expect(d).toBeLessThanOrEqual(90);
  });
});
