# Reasonix 0.53.1-vision.6 黑盒测试用例

- 版本：`0.53.1-vision.6`
- 日期：2026-11-28
- 被测对象：Web dashboard「功能中心」15 个面板 / 16 个按钮 + `reasonix desktop` JSON-RPC
- 测试方式：黑盒。启动真实 sidecar，按前端按钮实际发送的 RPC 原样发送，不 mock 后端；模型未被调用（临时 API key 是假的）。
- 执行命令：`bash scripts/smoke-vision6.sh`（内含两轮按钮黑盒）；单跑：`python3 scripts/panel-blackbox.py`
- 结果：**16/16 按钮通过；两轮结果一致。**

## 0. 冒烟测试

| 步骤 | 检查 | 结果 |
|---|---|---|
| S1 | `package.json` 版本 = `0.53.1-vision.6` | ✅ |
| S2 | 后端 `tsc --noEmit` | ✅ |
| S3 | dashboard `tsc --noEmit` | ✅ |
| S4 | dashboard 构建产物存在，`app.js` 内含「功能中心」 | ✅ |
| S5 | `node dist/cli/index.js --version` | ✅ |
| S6 | sidecar `$ready` 后 `/status` 返回 `$slash_result`，成本行无 `$¥` 双符号 | ✅ |
| S7 | 按钮黑盒第 1 轮 16/16 | ✅ |
| S8 | 按钮黑盒第 2 轮 16/16 | ✅ |

## 1. 按钮用例与结果

| ID | 面板 | 按钮 | 前端发送 | 期望 | 实测首行 | 结果 |
|---|---|---|---|---|---|---|
| BT-01 | 成本条 | 看本轮花费 | `slash: cost` | 返回 `$slash_result`；无轮次时给空态说明 | `no turn yet — /cost shows the most recent turn...` | ✅ |
| BT-02 | 用量页 | 看用量 | `slash: stats` | 返回用量或空态 | `no usage data yet.` | ✅ |
| BT-03 | 一键校验 | 跑 typecheck | `slash: check typecheck` | 立即返回“本地跑/0 token” | `running typecheck locally — no model call, 0 tokens` | ✅ |
| BT-04 | 代码导航 | 看导航状态 | `slash: codenv` | 报 LSP 是否安装、文件/符号索引数 | `language server: not installed` | ✅ |
| BT-05 | 体检 | 开始体检 | `slash: doctor` | 先 `$slash_info` 再 `$slash_result` | `⚕ Doctor — running health checks…` | ✅ |
| BT-06 | 文件/符号检索 | 搜索 `budget` | `slash: filesearch budget` | 文件名+符号命中，0 token | `query: budget · 1267 files / 2897 symbols indexed` | ✅ |
| BT-07 | 任务页 | 看任务 | `slash: jobs` | 任务列表或空态 | `◈ jobs · 0 running · 0 total` | ✅ |
| BT-08 | 上下文条 | 看上下文 | `slash: context` | system/tools/log/input 分项 | `context: ~13.7K of 977K (1%) · system 4.9K · tools 8.8K` | ✅ |
| BT-09 | 记忆 | 列记忆 | `slash: memory list` | 记忆列表或空态 | `no user memories yet.` | ✅ |
| BT-10 | Skills | 列技能 | `slash: skill list` | 技能列表 | `User skills (6):` | ✅ |
| BT-11 | Hooks | 看钩子 | `slash: hooks` | 钩子列表或空态 | `no hooks configured.` | ✅ |
| BT-12 | 计划 | 看计划 | `slash: plans` | 当前计划/归档或空态 | `▸ active plan: (none)` | ✅ |
| BT-13 | 回退 | 列检查点 | `slash: checkpoint list` | 检查点列表或空态 | `no checkpoints yet` | ✅ |
| BT-14 | 截图入口 | 附加图片 | `slash: image desktop/src-tauri/icons/128x128.png` | 校验 PNG、报 mime/大小/1,024 token，挂到下一轮 | `attached image/png · 7KB · ~1024 tok/张` | ✅ |
| BT-15 | 会话导入导出 | 扫描可导入 | `session_import_scan` | 返回 `$session_import_sources` | `$session_import_sources` | ✅ |
| BT-16 | 会话导入导出 | 导出 Markdown | `session_export` | 有消息时写 `~/.reasonix/exports/*.md`；无消息返回空态 | `empty session — nothing to export`（空态分支） | ✅（空态）；成功分支待真实会话补测 |

## 2. 覆盖说明（不吹牛）

- **已覆盖**：15 个面板全部打开路径、16 个按钮的点击链路、空态、`/check` 与 `/doctor` 的异步 `$slash_info`、图片附加、会话扫描、导出空态。
- **未覆盖**：导出成功分支（需要一条真实会话消息，而黑盒测试不调用模型）；浏览器里 Tauri `saveDialog` 的原生弹窗（headless 环境没有桌面壳）。
- **0 token 证据**：所有按钮均走 `{cmd:"slash"}` / 本地 RPC，临时 key 是假的，没有任何 `user_input` 被发送；测试通过即说明没有触发模型请求。
- **前端类型**：`npx tsc --noEmit -p dashboard` 通过；构建产物 `dashboard/dist/app.js` 含 `功能中心`。

## 3. 复现

```bash
cd reasonix-0.53.0-source
npx tsup
bash scripts/smoke-vision6.sh
```

期望最后一行：`SMOKE PASS (0.53.1-vision.6)`。
