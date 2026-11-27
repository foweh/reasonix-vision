import { useState } from "react";
import type { GlmResultEvent, OutgoingCommand } from "../protocol";
import { I } from "../icons";

export function GlmPanel({ result, onClose, onCommand }: { result: GlmResultEvent | null; onClose: () => void; onCommand: (cmd: OutgoingCommand) => void }) {
  const [key, setKey] = useState("");
  const [query, setQuery] = useState("");
  return (
    <div className="settings-mask" onClick={onClose}>
      <div className="glm-shell" onClick={(e) => e.stopPropagation()}>
        <div className="settings-head">
          <div><h2>GLM 助手</h2><div className="desc">免费额度 · 独立账本 · 不进 12 万/日主账 · 防 429 退避</div></div>
          <div className="grow" /><button type="button" className="close-btn" onClick={onClose} aria-label="关闭"><I.x size={14} /></button>
        </div>
        <section className="glm-block">
          <h3>Key</h3>
          <div className="glm-row">
            <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="GLM API Key（只存本机 ~/.reasonix/glm.json）" type="password" />
            <button type="button" onClick={() => onCommand({ cmd: "glm_config_save", apiKey: key.trim() })}>保存</button>
            <button type="button" className="ghost" onClick={() => onCommand({ cmd: "glm_get" })}>看配置</button>
          </div>
        </section>
        <section className="glm-block">
          <h3>快速找文档</h3>
          <p>先本地粗筛（0 token），再让 GLM 挑该读哪几个文件；缓存命中直接读盘。</p>
          <div className="glm-row"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例如：token 账本 / 验证码 / provider" /><button type="button" disabled={!query.trim()} onClick={() => onCommand({ cmd: "glm_find_docs", query: query.trim() })}>找文档</button></div>
        </section>
        <section className="glm-block">
          <h3>文件地图</h3><p>扫当前工作区，产出目录树 + 每文件一句话职责；同一目录第二次读缓存。</p>
          <div className="glm-row"><button type="button" onClick={() => onCommand({ cmd: "glm_file_map" })}>生成 / 读缓存</button><button type="button" className="ghost" onClick={() => onCommand({ cmd: "glm_cache_clear" })}>清缓存</button></div>
        </section>
        <section className="glm-block">
          <h3>结果</h3>
          {result ? (<><div className="glm-meta">{result.kind} · {result.cached ? "缓存命中" : "本次调用"} · {result.ledger ? `GLM 今日 ${result.ledger.calls} 次 / 429×${result.ledger.rateLimited}` : "无账"}</div><pre className="glm-output">{result.raw}</pre>{result.paths?.length ? <div className="glm-paths">候选：{result.paths.join(" · ")}</div> : null}</>) : <p className="webai-muted">还没有结果。</p>}
        </section>
        <div className="tools-foot">GLM 只给候选与摘录；最终判断和写代码仍由主模型负责。</div>
      </div>
    </div>
  );
}
