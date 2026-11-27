# Reasonix 0.53.1-vision.7 实施规划（网页 AI 接入）

> 本版只追加，不改 v1–v14 的历史口径。先提交本规划，再开始改代码。
> 底座固定：`esengine/DeepSeek-Reasonix` tag `desktop-v0.53.0`；不引入 2.x Go 前端。

## 0. 本轮用户新增要求（登记）

- R17 续：Reasonix 要能直接调用网页版豆包，不是只靠 EcoLoop 扩展。
- R18 续：登录优先扫码；登录中出现人机验证，桌面弹题目/截图并暂停，等用户完成，绝不代答、不绕过。
- R19 续：只接收回复文本与该轮生成的文件；不把整页 DOM、推荐栏、历史消息当上下文。
- R20 续：所有点击必须是模拟用户点击 + 随机抖动；禁止 `element.click()` 作为主路径。
- R21 续：6 个平台（豆包、Kimi、千问、DeepSeek、GLM、元宝）逐一实测，未登录如实标“未测”。
- R22 续：Reasonix 自己决定是否新建对话；生图/问答复用，派活按任务类型各开独立云电脑会话。
- R23 续：按模式路由表执行。
- R25 续：GLM 免费，用于找文档、做文件地图、批量摘要；防 429 退避、断点续跑、单独记账，不占主账。
- 成本：网页 AI 链路模型 token = 0；GLM 不计人民币、不计 12 万/日主账；任何界面不出现美元。
- 流程：先规划提交 GitHub，再开发；每个功能必须有前端按钮/入口。
- 不做：2.x 前端、自动破解验证码、伪造登录态、后台批量刷网页 AI。

## 1. 目标与边界

### 1.1 本轮交付目标

1. 在 0.53 内新增 **网页 AI provider**：能打开 6 个站点、扫码登录、检测人机验证、发消息、收回复。
2. 前端新增「网页 AI」面板：站点卡片、登录、状态、测试发送、验证弹窗、桥接服务开关。
3. 新增任务路由器：`chat` / `cloud`，按 `站点 + 任务类型 + 任务名` 决定复用还是新开。
4. 新增 GLM 助手：`glm_find_docs`（找文档）、`glm_file_map`（文件地图），带磁盘缓存、429 退避、独立额度账。
5. 所有功能有前端入口；所有点击走 CDP `Input.dispatchMouseEvent`，带随机抖动。
6. 冒烟 + 黑盒 + 单测 + 真实平台矩阵（能测多少测多少，不冒充）。

### 1.2 明确不在本轮

- 不把网页 AI 当工具调用型模型：网页 AI 不返回结构化 `tool_calls`，本轮定位为“文本/任务代理”，Reasonix 本地工具仍走 API 模型。
- 不做验证码识别/代答；只检测、截图、弹窗、等待。
- 不重写 2.x；不改 `frontend-next`。

## 2. 架构

```
dashboard (React)
  └─ 网页 AI 面板 / GLM 面板
        │  {cmd:"webai_*"} / {cmd:"glm_*"}  (0 token)
        ▼
desktop.ts sidecar
  ├─ WebAiManager ── CDP ── Chrome/Chromium
  │     ├─ 站点适配器（6 个）
  │     ├─ 登录态 / 二维码 / 验证码检测
  │     ├─ 拟人点击 / 逐字输入 / 回复抽取
  │     └─ 会话路由（taskKey → 标签页/新对话）
  ├─ WebAiBridge (127.0.0.1, OpenAI-compatible /v1)
  │     └─ 可选：把网页 AI 当 provider 给 0.53 的 DeepSeekClient 用
  └─ GlmAssistant
        ├─ OpenAI-compat client → open.bigmodel.cn
        ├─ find_docs / file_map
        ├─ cache: ~/.reasonix/glm-cache/
        └─ ledger: ~/.reasonix/glm-ledger.json（独立，不进主账）
```

### 2.1 为什么用 CDP

- 0.53 桌面前端是 Tauri，Node sidecar 已有长连接；CDP 不需要把 Playwright 塞进安装包。
- `Input.dispatchMouseEvent` / `Input.insertText` 产生 `isTrusted` 事件，满足 R20。
- 能复用用户已开的 Chrome（9222），也能自己拉起独立 profile（扫码登录用）。

### 2.2 浏览器策略

- 默认：先探测 `http://127.0.0.1:9222`；有就复用。
- 没有：以 `--remote-debugging-port=9333 --user-data-dir=~/.reasonix/webai-profile` 拉起 Chromium/Chrome，窗口可见，用户扫码。
- 每个站点一个持久标签页；`taskKey` 映射到标签页内的新对话或复用。
- 关闭时不杀用户已有 Chrome，只杀自己拉起的进程。

## 3. 站点适配契约

`src/webai/sites.ts` 定义：

- `id/label/loginUrl/homeUrl/hosts`
- `inputSelectors[] / sendSelectors[] / replySelectors[] / qrSelectors[]`
- `newChatSelectors[] / newChatLabels[]`
- `cloudEntryLabels[]`（豆包“云电脑/工作”）
- `captchaHints[]`（请完成验证、安全验证、拖动滑块、人机验证、验证码、账号安全）
- `replyMode`: `last-assistant` / `new-nodes`

首版 6 个：doubao、kimi、qwen、deepseek、glm、yuanbao。选择器先沿用 EcoLoop 的启发式，实测后再修。

## 4. 登录与验证码

### 4.1 扫码优先

- `webai_login(site)` → 打开 `loginUrl`。
- 检测页面是否已有二维码（`qrSelectors` 或含“扫码登录”文案）。
- 有二维码 → 状态 `waiting_scan`，前端显示截图 + “请用手机扫码”；不自动点账号密码登录。
- 二维码过期 → 状态 `qr_expired`，前端按钮“刷新二维码”。

### 4.2 人机验证

- 检测顺序：URL/标题/页面文本命中 `captchaHints`，或页面出现滑块/iframe 验证容器。
- 命中 → 状态 `needs_human`：
  - 前端弹窗显示验证区域截图（CDP `Page.captureScreenshot` + clip）。
  - 同时把浏览器窗口 `Page.bringToFront`。
  - 任务挂起，不重试、不点击验证、不计费。
- 用户在前端点“我已完成”或页面验证消失 → `resolved`，桥接继续原任务。
- 超时 10 分钟 → `needs_human_timeout`，任务保留断点，可手动恢复。

## 5. 拟人点击与输入（R20）

统一 `human.ts`：

1. 取元素中心 + 随机 ±3px 抖动。
2. `Input.dispatchMouseEvent mouseMoved` 2–4 次（贝塞尔近似）。
3. `mousePressed` → 随机 50–150ms → `mouseReleased`。
4. 点击间隔随机 200–600ms；同一元素连续点击至少 300ms。
5. 输入：先真实点击聚焦，再 `Input.insertText`；逐字模式按 30–90ms/字（可配置）。
6. 回车前随机 200–800ms。
7. 每次点击写 `~/.reasonix/webai-clicks.log`：site、selector、坐标、抖动、耗时、`trusted=true`。
8. 兜底 `element.click()` 只允许在 CDP 不可用时，日志标 `trusted=false`，前端状态显示降级。

## 6. 回复接收（R19）

- 发送前记录回复节点数量/最后一条文本。
- 发送后轮询（500ms）等待新 assistant 节点；连续 2 次文本不变且长度 > 0 视为完成。
- 只取该轮新增的 assistant 文本；文件链接单独抽 `a[href]` 中下载/附件后缀，最多 8 条。
- 超时按站点：对话 180s，云电脑 600s。
- 返回结构：`{ text, files[], site, mode, taskKey, elapsedMs }`。
- 落盘：写入当前 Reasonix 会话的 `assistant` 消息；回放走原 session 机制。

## 7. 会话路由（R22/R23）

`src/webai/router.ts`：

- 输入：`site`、`intent`（image/write/qa/task/compare）、`taskName`。
- 输出：`{ mode: "chat"|"cloud", fresh: boolean, taskKey }`。
- 规则：
  - 生图/改图/写作/问答/分析 → `chat`，`fresh=false`（同站点同一对话续用）。
  - 做文件/跑代码/装环境 → `cloud`，`fresh=true`，`taskKey = site:cloud:<taskName>`；同 taskName 追问复用。
  - 跨平台对比 → 各站点 `chat`，每站一条。
  - 其他站点 → `chat`，按 taskName 分。
- 新建动作也走拟人点击；点不到再用 `freshUrl` 导航。

## 8. 网页 AI 作为 provider（可选，不影响本地工具）

- `WebAiBridge` 暴露 `http://127.0.0.1:9417/v1`：
  - `GET /v1/models` → `doubao-web` 等。
  - `POST /v1/chat/completions` → 取最后一条 user 文本，交给对应站点；返回 OpenAI 格式，`usage` 全 0。
- 前端「网页 AI」面板有“设为当前模型”按钮：写 `baseUrl=http://127.0.0.1:9417/v1`、`model=doubao-web`、`apiKey=webai-local`。
- 提醒：网页 AI 不理解 0.53 的工具 schema，本轮只做纯文本；需要本地工具时切回 API 模型。

## 9. GLM 助手（R25）

### 9.1 客户端

- `src/glm/client.ts`：OpenAI-compat，默认 `https://open.bigmodel.cn/api/paas/v4`，模型 `glm-4.5-flash`。
- Key：`~/.reasonix/glm.json` 或 `GLM_API_KEY`；前端可填。
- 超时 60s；429/5xx 指数退避（1s→2s→4s，最多 3 次）；单飞并发 1。

### 9.2 两个能力

- `glm_find_docs(query, root)`：先本地 `rg` 粗筛（0 token），把候选路径 + 前 40 行摘要发给 GLM，返回“该读哪几个文件/哪几段”，缓存 `~/.reasonix/glm-cache/docs/<hash>.json`。
- `glm_file_map(root)`：扫目录（跳过 node_modules/dist/.git），把文件列表 + 首行注释发给 GLM，返回目录树 + 每文件一句话职责 + 入口/配置/生成物标记；缓存按 root+mtime。
- 前端「GLM 助手」面板：两个输入 + 两个按钮 + 缓存命中显示。

### 9.3 账本

- `~/.reasonix/glm-ledger.json`：日期、调用数、prompt/completion tokens、429 次数。
- 不计入 `daily-tokens.json`，不触发 80%/100% 闸；仅展示“GLM 免费额度账”。

## 10. 前端改动

- `dashboard/src/ui/webai-panel.tsx`：6 站点卡片；每卡：状态灯、扫码登录、测试、发送、云电脑/对话切换。
- 验证弹窗：截图 + “我已完成” + “打开浏览器”；显示 `needs_human` 倒计时。
- `dashboard/src/ui/glm-panel.tsx`：key 输入、找文档、文件地图、缓存/额度。
- 侧栏入口：「网页 AI」「GLM 助手」。
- 协议新增：`$webai_status`、`$webai_login`、`$webai_captcha`、`$webai_reply`、`$glm_result`。
- 所有按钮走 `{cmd:"webai_*"}` / `{cmd:"glm_*"}`，0 token。

## 11. 测试与验收

### 11.1 单测（离线）

- `tests/webai-router.test.ts`：R22/R23 全表。
- `tests/webai-human.test.ts`：抖动范围、点击序列、日志字段。
- `tests/webai-sites.test.ts`：6 站点必备字段。
- `tests/glm-cache.test.ts`：缓存命中、429 退避、账本不写主账。
- `tests/webai-bridge.test.ts`：OpenAI 兼容响应、usage=0、错误可读。

### 11.2 模拟 E2E

- 本地 `tests/fixtures/webai-mock.html`：输入框、发送按钮、回复节点、二维码占位、验证码占位。
- 用 CDP 打开 file:// 页面，跑“登录→发→收→验证暂停→继续”，断言拟人点击日志 `trusted=true`。

### 11.3 真实矩阵（R21）

| 平台 | 打开 | 登录态 | 发一条 | 收一条 | 结论 |
|---|---|---|---|---|---|
| 豆包 | 待测 | 待测 | 待测 | 待测 | |
| Kimi | 待测 | 待测 | 待测 | 待测 | |
| 千问 | 待测 | 待测 | 待测 | 待测 | |
| DeepSeek | 待测 | 待测 | 待测 | 待测 | |
| GLM | 待测 | 待测 | 待测 | 待测 | |
| 元宝 | 待测 | 待测 | 待测 | 待测 | |

未登录/风控 → 写“未测 + 原因”，不冒充通过。

### 11.4 冒烟与黑盒

- `scripts/smoke-vision7.sh`：版本、构建、tsc、单测、mock E2E、前端按钮黑盒。
- `scripts/webai-blackbox.py`：网页 AI 面板按钮逐一点，断言 0 token。
- 验收文档记录真实截图/输出。

## 12. 实施顺序

1. 本规划提交 GitHub（先做）。
2. 协议/站点/路由器/拟人点击（纯函数 + 单测）。
3. CDP 会话 + 登录/验证码检测 + mock E2E。
4. 桥接服务 + desktop 命令 + 前端面板。
5. GLM 客户端 + 两个能力 + 面板。
6. 真实 6 平台矩阵（能测多少测多少）。
7. 冒烟/黑盒/文档/推送。

## 13. 版本与验收口径

- 版本：`0.53.1-vision.7`。
- 完成定义：R17–R25 每条有代码、有按钮、有测试证据；没做到的不打勾。
- 金额：只显示人民币；网页 AI 与 GLM 免费额度不伪装成人民币成本。
- 本规划提交后，后续每条用户要求先补进 v15 再改代码。
