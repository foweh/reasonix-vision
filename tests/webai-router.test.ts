import { describe, expect, it } from "vitest";
import { inferIntent, routeTask, shouldReuseTask } from "../src/webai/router.js";

describe("webai router (R22/R23)", () => {
  it("生图/写作复用对话，不新开", () => {
    expect(routeTask("doubao", "image", "海报").fresh).toBe(false);
    expect(routeTask("doubao", "write", "周报").fresh).toBe(false);
  });
  it("派活走云电脑，按任务名新开", () => {
    const r = routeTask("doubao", "task", "装环境");
    expect(r.mode).toBe("cloud");
    expect(r.fresh).toBe(true);
    expect(r.taskKey).toBe("doubao:cloud:装环境");
  });
  it("非豆包派活降级为新对话，不假装有云电脑", () => {
    const r = routeTask("kimi", "task", "装环境");
    expect(r.mode).toBe("chat");
    expect(r.fresh).toBe(true);
    expect(r.taskKey).toBe("kimi:chat:task:装环境");
  });
  it("跨平台对比每站新开", () => {
    expect(routeTask("kimi", "compare", "模型对比").fresh).toBe(true);
  });
  it("同 taskKey 追问复用云电脑，异键新开", () => {
    expect(shouldReuseTask("cloud", false, "https://www.doubao.com/chat/local_1")).toBe(true);
    expect(shouldReuseTask("cloud", true, "https://www.doubao.com/chat/local_1")).toBe(false);
    expect(shouldReuseTask("cloud", false, undefined)).toBe(false);
  });
  it("自然语言推断意图", () => {
    expect(inferIntent("画一张猫")).toBe("image");
    expect(inferIntent("帮我写个报告")).toBe("write");
    expect(inferIntent("进云电脑跑代码")).toBe("task");
    expect(inferIntent("Kimi 和豆包哪个好")).toBe("compare");
  });
});
