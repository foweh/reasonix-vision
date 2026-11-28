import { describe, expect, it } from "vitest";
import { classifyDelegation, slugForTask } from "../src/delegation/classify.js";

describe("delegation classify", () => {
  it("把生日网站这种简单绿地交给豆包", () => {
    expect(classifyDelegation("做个生日快乐的网站，给我代码").mode).toBe("delegate");
  });
  it("把单页前端交给豆包", () => {
    expect(classifyDelegation("写一个个人主页落地页").mode).toBe("delegate");
  });
  it("仓库内修改留在 0.53", () => {
    expect(classifyDelegation("改一下现有项目的登录页面").mode).toBe("self");
  });
  it("数据库/支付/部署等复杂信号留在 0.53", () => {
    expect(classifyDelegation("做个后台管理系统，带数据库和支付").mode).toBe("self");
  });
  it("非网页任务留在 0.53", () => {
    expect(classifyDelegation("写个 Python 脚本处理 CSV").mode).toBe("self");
  });
  it("slug 安全且可读", () => {
    expect(slugForTask("做个生日网站")).toMatch(/^task-[0-9a-f]{8}$/);
    expect(slugForTask("birthday site")).toBe("birthday-site");
  });
});
