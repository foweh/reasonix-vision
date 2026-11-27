import { useState } from "react";
import { I } from "../icons";

export type PanelButton = {
  id: string;
  label: string;
  kind: "slash" | "rpc" | "export";
  command?: string;
  args?: string;
};

export type PanelDef = {
  id: string;
  title: string;
  desc: string;
  buttons: PanelButton[];
  /** Optional one-line input used as the last argument (file search / image path). */
  input?: { key: string; placeholder: string; defaultValue: string };
};

/**
 * The 15 panels from the acceptance doc. Every button is a local RPC or a
 * frontend action — none of them goes through `user_input`, so clicking here
 * costs 0 model tokens.
 */
export const PANEL_DEFS: PanelDef[] = [
  {
    id: "cost",
    title: "成本条",
    desc: "本轮 / 会话花费，人民币；80% 橙、100% 红",
    buttons: [{ id: "cost-now", label: "看本轮花费", kind: "slash", command: "cost" }],
  },
  {
    id: "usage",
    title: "用量页",
    desc: "turns、cache 命中率、单价",
    buttons: [{ id: "usage-stats", label: "看用量", kind: "slash", command: "stats" }],
  },
  {
    id: "check",
    title: "一键校验",
    desc: "本地跑 typecheck / lint / test，0 模型调用",
    buttons: [{ id: "check-type", label: "跑 typecheck", kind: "slash", command: "check typecheck" }],
  },
  {
    id: "code-nav",
    title: "代码导航",
    desc: "LSP 是否可用、索引了多少文件/符号",
    buttons: [{ id: "code-status", label: "看导航状态", kind: "slash", command: "codenv" }],
  },
  {
    id: "doctor",
    title: "体检",
    desc: "配置、密钥、工具、工作区逐项检查",
    buttons: [{ id: "doctor-run", label: "开始体检", kind: "slash", command: "doctor" }],
  },
  {
    id: "filesearch",
    title: "文件 / 符号检索",
    desc: "本地索引 + 文件名/符号，0 token",
    buttons: [{ id: "filesearch-run", label: "搜索", kind: "slash", command: "filesearch" }],
    input: { key: "q", placeholder: "关键词，如 budget", defaultValue: "budget" },
  },
  {
    id: "jobs",
    title: "任务页",
    desc: "后台命令、PID、端口、退出码",
    buttons: [{ id: "jobs-list", label: "看任务", kind: "slash", command: "jobs" }],
  },
  {
    id: "context",
    title: "上下文条",
    desc: "system / tools / log / input 各占多少",
    buttons: [{ id: "context-now", label: "看上下文", kind: "slash", command: "context" }],
  },
  {
    id: "memory",
    title: "记忆",
    desc: "项目记忆 + 全局记忆",
    buttons: [{ id: "memory-list", label: "列记忆", kind: "slash", command: "memory list" }],
  },
  {
    id: "skills",
    title: "Skills",
    desc: "已安装技能、来源与运行方式",
    buttons: [{ id: "skills-list", label: "列技能", kind: "slash", command: "skill list" }],
  },
  {
    id: "hooks",
    title: "Hooks",
    desc: "UserPromptSubmit / Stop 等钩子",
    buttons: [{ id: "hooks-list", label: "看钩子", kind: "slash", command: "hooks" }],
  },
  {
    id: "plans",
    title: "计划",
    desc: "当前计划步骤 + 历史归档",
    buttons: [{ id: "plans-list", label: "看计划", kind: "slash", command: "plans" }],
  },
  {
    id: "rollback",
    title: "回退",
    desc: "检查点列表；恢复用 /restore",
    buttons: [{ id: "checkpoint-list", label: "列检查点", kind: "slash", command: "checkpoint list" }],
  },
  {
    id: "image",
    title: "截图入口",
    desc: "本地图片附加到下一轮；1,024 token/张",
    buttons: [{ id: "image-attach", label: "附加图片", kind: "slash", command: "image" }],
    input: {
      key: "image",
      placeholder: "图片绝对路径",
      defaultValue: "desktop/src-tauri/icons/128x128.png",
    },
  },
  {
    id: "session-io",
    title: "会话导入导出",
    desc: "导出 Markdown；扫描本机可导入的会话",
    buttons: [
      { id: "session-export", label: "导出 Markdown", kind: "rpc", command: "session_export" },
      { id: "session-scan", label: "扫描可导入", kind: "rpc", command: "session_import_scan" },
    ],
  },
];

export function ToolsPanel({
  onClose,
  onSlash,
  onRpc,
  onExport,
}: {
  onClose: () => void;
  onSlash: (command: string) => void;
  onRpc: (command: string) => void;
  onExport: () => void;
}) {
  const [inputs, setInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(PANEL_DEFS.filter((p) => p.input).map((p) => [p.id, p.input!.defaultValue])),
  );

  return (
    <div className="settings-mask" onClick={onClose}>
      <div className="tools-shell" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <div>
            <h2>功能中心</h2>
            <div className="desc">15 个面板 · 点击走本地 RPC · 0 token</div>
          </div>
          <div className="grow" />
          <button type="button" className="close-btn" onClick={onClose} aria-label="关闭">
            <I.x size={14} />
          </button>
        </div>
        <div className="tools-grid">
          {PANEL_DEFS.map((panel, idx) => (
            <section className="tools-card" key={panel.id} data-panel={panel.id}>
              <header>
                <span className="tools-num">{idx + 1}</span>
                <strong>{panel.title}</strong>
              </header>
              <p>{panel.desc}</p>
              {panel.input ? (
                <input
                  className="tools-input"
                  value={inputs[panel.id] ?? ""}
                  placeholder={panel.input.placeholder}
                  onChange={(e) =>
                    setInputs((prev) => ({ ...prev, [panel.id]: e.target.value }))
                  }
                />
              ) : null}
              <div className="tools-actions">
                {panel.buttons.map((btn) => (
                  <button
                    type="button"
                    key={btn.id}
                    data-button={btn.id}
                    onClick={() => {
                      if (btn.kind === "export") {
                        onExport();
                        return;
                      }
                      if (btn.kind === "rpc") {
                        if (btn.command) onRpc(btn.command);
                        return;
                      }
                      const extra = panel.input ? inputs[panel.id]?.trim() : "";
                      onSlash([btn.command, extra].filter(Boolean).join(" "));
                    }}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <div className="tools-foot">结果会以“0 tok”系统消息写进聊天区；不需要等模型。</div>
      </div>
    </div>
  );
}
