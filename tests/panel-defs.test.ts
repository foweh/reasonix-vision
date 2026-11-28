import { describe, expect, it } from "vitest";
import { PANEL_DEFS } from "../dashboard/src/ui/tools-panel";

describe("功能中心按钮映射（vision.6）", () => {
  it("15 个面板，面板 id 唯一", () => {
    expect(PANEL_DEFS).toHaveLength(15);
    expect(new Set(PANEL_DEFS.map((p) => p.id)).size).toBe(15);
  });

  it("每个按钮 id 全局唯一，且每个面板至少 1 个按钮", () => {
    const ids = PANEL_DEFS.flatMap((p) => p.buttons.map((b) => b.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const panel of PANEL_DEFS) expect(panel.buttons.length).toBeGreaterThan(0);
  });

  it("slash 按钮的命令非空；rpc/export 按钮不依赖 slash", () => {
    for (const panel of PANEL_DEFS) {
      for (const button of panel.buttons) {
        if (button.kind === "slash") expect(button.command?.trim()).toBeTruthy();
        if (button.kind === "rpc")
          expect(["session_import_scan", "session_export"]).toContain(button.command);
      }
    }
  });

  it("面板 14 的默认图片在仓库里存在（黑盒测试可复现）", async () => {
    const { existsSync } = await import("node:fs");
    const panel = PANEL_DEFS.find((p) => p.id === "image");
    expect(panel?.input?.defaultValue).toBe("desktop/src-tauri/icons/128x128.png");
    expect(existsSync(panel!.input!.defaultValue)).toBe(true);
  });
});
