import { cleanup, fireEvent, render, screen } from "@testing-library/react";
/** @vitest-environment jsdom */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DelegationResult } from "../dashboard/src/protocol.js";
import { WebAiPanel } from "../dashboard/src/ui/webai-panel.js";

const result: DelegationResult = {
  mode: "delegate",
  task: "做个生日快乐的网站",
  slug: "task-abc",
  dir: "/tmp/ws/delegations/task-abc",
  files: ["index.html", "styles.css"],
  checks: [{ name: "html", ok: true, detail: "ok" }],
  passed: true,
  elapsedMs: 1000,
  text: "done",
};

function renderPanel(overrides: Partial<Parameters<typeof WebAiPanel>[0]> = {}) {
  const onCommand = vi.fn();
  render(
    <WebAiPanel
      states={{}}
      delegation={null}
      review={null}
      commit={null}
      workspaceDir="/tmp/ws"
      onClose={() => {}}
      onCommand={onCommand}
      {...overrides}
    />,
  );
  return onCommand;
}

afterEach(() => cleanup());

describe("外包监工面板按钮", () => {
  it("交给豆包做把任务和工作区发给后端", () => {
    const onCommand = renderPanel();
    fireEvent.change(screen.getByPlaceholderText(/例：做个生日快乐/), {
      target: { value: "做个生日网站" },
    });
    fireEvent.click(screen.getByText("交给豆包做"));
    expect(onCommand).toHaveBeenCalledWith({
      cmd: "delegation_delegate",
      task: "做个生日网站",
      dir: "/tmp/ws",
    });
  });

  it("审查产物、退回重做、提交验收、查看产物都有按钮", () => {
    const onCommand = renderPanel({ delegation: result });
    fireEvent.click(screen.getByText("审查产物"));
    expect(onCommand).toHaveBeenCalledWith({ cmd: "delegation_review", dir: result.dir });
    expect(screen.getByText("提交验收").hasAttribute("disabled")).toBe(false);
    fireEvent.click(screen.getByText("提交验收"));
    expect(onCommand).toHaveBeenCalledWith({ cmd: "delegation_commit", dir: result.dir });
    fireEvent.click(screen.getByText("查看产物"));
    expect(screen.getByText("index.html")).toBeTruthy();
  });

  it("退回重做带审查失败项", () => {
    const failed = { ...result, passed: false };
    const review = {
      passed: false,
      checks: [],
      failures: ["server: 没有 server.js"],
      dir: result.dir,
    };
    const onCommand = renderPanel({ delegation: failed, review });
    fireEvent.click(screen.getByText("退回重做"));
    expect(onCommand).toHaveBeenCalledWith({
      cmd: "delegation_delegate",
      task: result.task,
      feedback: "server: 没有 server.js",
      dir: "/tmp/ws",
    });
  });

  it("未通过时提交按钮禁用", () => {
    const failed = {
      ...result,
      passed: false,
      checks: [{ name: "html", ok: false, detail: "缺 body" }],
    };
    renderPanel({ delegation: failed });
    expect(screen.getByText("提交验收").hasAttribute("disabled")).toBe(true);
  });
});
