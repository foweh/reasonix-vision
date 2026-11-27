import { useState } from "react";
import type { OutgoingCommand, WebAiState } from "../protocol";
import { I } from "../icons";

const SITES = [
  { id: "doubao", label: "豆包", hint: "对话 / 云电脑" },
  { id: "kimi", label: "Kimi", hint: "对话" },
  { id: "qwen", label: "千问", hint: "对话" },
  { id: "deepseek", label: "DeepSeek", hint: "对话" },
  { id: "glm", label: "智谱 GLM", hint: "对话" },
  { id: "yuanbao", label: "腾讯元宝", hint: "对话" },
];
const STATUS_LABEL: Record<string, string> = {
  logged_out: "未登录", waiting_scan: "等待扫码", logged_in: "已登录", needs_human: "待人工验证", busy: "忙", error: "错误",
};

export function WebAiPanel({ states, onClose, onCommand }: { states: Record<string, WebAiState>; onClose: () => void; onCommand: (cmd: OutgoingCommand) => void }) {
  const [site, setSite] = useState("doubao");
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<"auto" | "chat" | "cloud">("auto");
  const captcha = SITES.map((s) => states[s.id]).find((s) => s?.status === "needs_human");

  return (
    <div className="settings-mask" onClick={onClose}>
      <div className="webai-shell" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <div><h2>网页 AI</h2><div className="desc">6 个站点 · 扫码优先 · 点击与输入走 CDP 拟人 · 0 模型 token</div></div>
          <div className="grow" />
          <button type="button" className="close-btn" onClick={onClose} aria-label="关闭"><I.x size={14} /></button>
        </div>

        {captcha ? (
          <section className="webai-captcha" data-captcha={captcha.site}>
            <div className="webai-captcha-head"><strong>{SITES.find((s) => s.id === captcha.site)?.label} 需要你完成验证</strong><span>任务已暂停，不重试、不猜答案</span></div>
            {captcha.screenshot ? <img src={`data:image/png;base64,${captcha.screenshot}`} alt="验证区域截图" /> : <p>{captcha.detail}</p>}
            <div className="webai-actions">
              <button type="button" onClick={() => onCommand({ cmd: "webai_resume", site: captcha.site })}>我已完成，继续</button>
              <button type="button" className="ghost" onClick={() => onCommand({ cmd: "webai_focus", site: captcha.site })}>打开浏览器</button>
            </div>
          </section>
        ) : null}

        <div className="webai-toolbar">
          <button type="button" onClick={() => onCommand({ cmd: "webai_bridge_start" })}>启动桥接 :9417</button>
          <button type="button" className="ghost" onClick={() => onCommand({ cmd: "webai_bridge_stop" })}>停止桥接</button>
          <button type="button" className="ghost" onClick={() => onCommand({ cmd: "webai_status" })}>刷新状态</button>
          <span className="webai-muted">浏览器需开 9222 调试端口；登录优先扫码</span>
        </div>

        <div className="webai-grid">
          {SITES.map((s) => {
            const status = states[s.id]?.status ?? "logged_out";
            return (
              <section className="webai-card" key={s.id} data-site={s.id}>
                <header><span className={`webai-dot ${status}`} /><strong>{s.label}</strong><span className="webai-status">{STATUS_LABEL[status] ?? status}</span></header>
                <p>{states[s.id]?.detail ?? "尚未检测；点登录开始"}</p>
                <div className="webai-actions">
                  <button type="button" onClick={() => onCommand({ cmd: "webai_login", site: s.id })}>扫码登录</button>
                  <button type="button" className="ghost" onClick={() => onCommand({ cmd: "webai_send", site: s.id, prompt: "用一句话介绍你自己", intent: "qa", taskName: "自检" })}>发一句测试</button>
                  <button type="button" className="ghost" onClick={() => onCommand({ cmd: "webai_use_model", site: s.id })}>设为模型</button>
                </div>
                <div className="webai-muted">{s.hint}</div>
              </section>
            );
          })}
        </div>

        <section className="webai-compose">
          <div className="webai-compose-row">
            <select value={site} onChange={(e) => setSite(e.target.value)}>{SITES.map((s) => <option value={s.id} key={s.id}>{s.label}</option>)}</select>
            <select value={mode} onChange={(e) => setMode(e.target.value as "auto" | "chat" | "cloud")}><option value="auto">自动判定</option><option value="chat">对话</option><option value="cloud">云电脑</option></select>
            <span className="webai-muted">自动判定：生图/问答复用对话；派活按任务名开独立云电脑</span>
          </div>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="给网页 AI 的任务；0 token，本机浏览器执行" rows={3} />
          <div className="webai-actions">
            <button type="button" disabled={!prompt.trim()} onClick={() => { onCommand({ cmd: "webai_send", site, prompt: prompt.trim(), taskName: prompt.trim().slice(0, 30), mode: mode === "auto" ? undefined : mode }); setPrompt(""); }}>发送到网页 AI</button>
            <button type="button" className="ghost" onClick={() => setPrompt("")}>清空</button>
          </div>
        </section>
        <div className="tools-foot">回复只取该轮 assistant 文本与该轮文件链接；不抓整页、不抓历史。</div>
      </div>
    </div>
  );
}
