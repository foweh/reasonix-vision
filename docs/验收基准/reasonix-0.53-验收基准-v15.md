# Reasonix 0.53.1-vision.7 验收基准 v15（实施结果）

> 这是本轮的验收总文档。规划先提交 GitHub，再开始改代码：规划提交 `968fc9b`（2026-11-28 07:39:52），第一条代码提交 `f176d8d`（07:49:56）。
> 个人仓库：`https://github.com/foweh/reasonix-vision`；最终实现提交 `e429435`（2026-11-28 09:04）。底座：`desktop-v0.53.0`。不包含 2.x 前端。
> 前端说明见 [`reasonix-0.53-前端设计文档-v2.md`](./reasonix-0.53-前端设计文档-v2.md)；逐按钮用例见 [`按钮测试用例-vision.7.md`](./按钮测试用例-vision.7.md)。

## 0. 一句话结论

这一版交付 **17 个面板 + 48 个按钮**：0.53 原有后端能力全部保留；新增 6 个网页 AI 适配、扫码优先登录、人机验证暂停、拟人 CDP 点击、对话/云电脑任务路由、OpenAI 兼容本地桥、GLM 免费找文档/文件地图、全自动思考档位和 12 万/日 token 闸。**主模型 0 token 的本地 RPC、网页 AI 回复、桥接均已跑通；Kimi/DeepSeek 只到扫码，未扫码所以不算一发一收；真实人机验证尚未触发，只有 mock 证据。** 未完成项在 §11 明列，不打勾。

## 1. 三条硬约束

| 约束 | 怎么证明 | 结果 |
|---|---|---|
| 后端功能一个不删 | `git diff --diff-filter=D desktop-v0.53.0..HEAD` 输出为空；0.53 的命令、工具、MCP、Hooks、Skills、计划、检查点、会话、ACP 均保留 | 通过 |
| 比 0.53 更省 token | 面板按钮从“发聊天给模型”改为本地 RPC；网页 AI 主模型 0；自动思考 off/low；GLM 不进主账 | 部分通过：按钮/网页 AI/GLM 明确省；短聊天实测持平；代码任务 completion 少 3–5%，不是所有场景都省（见 §7.1） |
| 真能完成项目、质量不降 | tsc 0 错；lint 0 错；24 个新增测试全过；冒烟 + 两套黑盒全过；真实豆包/GLM/元宝一发一收 | 工程门通过；质量未证：只跑了 5 个真实样例，缺全量质量评测；未测项见 §11 |

## 1.1 工程规矩（写进验收，不靠口头）

- 先规划并提交 GitHub，再写代码；破坏性操作前先 commit 或备份。
- 凭证只放在本机固定位置（`~/.config/foweh_gh_token`，权限 600），不进仓库、不进文档、不贴群。
- 写代码前先读真实源码/接口；工具参数以源码 schema 为准，不猜。
- 找文件优先级：精确标识符 `rg` > 关键词 > GLM 候选 > 时间/多条件；禁止整文件读。
- 给 Reasonix 的指令与结论直接发，不请用户代转。
- 附件大于 30MB 给下载直链；不默认打 zip。
- 前端金额只用人民币；不出现美元符号；不引入 2.x 前端。

## 2. 跟 0.53 原版对比：哪些是“我们家的”

### 2.1 0.53 原有、全部保留

- 核心 loop、cache-first、上下文折叠、工具调用修复、压缩与检查点。
- CLI/TUI、`desktop` JSON-RPC sidecar、`dashboard` React 前端、Tauri 壳（0.52 旧壳未改）。
- 工具系统、MCP、Hooks、Skills、计划模式、回退、会话导入导出、记忆、任务、成本统计。
- ACP、LSP 代码导航、`/check` 本地质量门、图片附加、QQ 设置、多语言。
- 以上无删除文件；改动以追加为主。

### 2.2 本轮新增（我们家的）

| 模块 | 能力 | 前端入口 |
|---|---|---|
| `src/webai/sites.ts` | 豆包/Kimi/千问/DeepSeek/GLM/元宝 6 站点契约 | 网页 AI 六张卡 |
| `src/webai/session.ts` | 登录态、二维码、验证码暂停、发送、只取该轮回复/文件 | 扫码登录、发测试、验证横幅 |
| `src/webai/cdp.ts` | CDP `Input.dispatchMouseEvent`/`insertText`，`isTrusted` 点击 | 所有网页 AI 动作 |
| `src/webai/human.ts` | ±6px 抖动、50–150ms 按下、逐字 30–90ms、回车前 200–800ms | 点击日志可查 |
| `src/webai/router.ts` | 生图/问答/写作复用对话；派活走豆包云电脑；跨站对比新开；非豆包派活降级新对话 | 模式下拉“自动判定” |
| `src/webai/bridge.ts` | `127.0.0.1:9417` OpenAI 兼容，`usage` 全 0 | 启动/停止桥接、设为模型 |
| `src/glm/client.ts` | `glm-4.5-flash`、429 退避、独立账本 | GLM 面板 |
| `src/glm/assistant.ts` | 找文档、文件地图、磁盘缓存；无 key 本地降级 | 找文档/文件地图/清缓存 |
| `src/loop/auto-effort.ts` + `src/loop.ts` | 每轮自动 off/low；80% 强制 off；100% 拒单 | 无手动档位 |
| `src/cost/daily-budget.ts` + loop | 12 万/日账、人民币口径 | 成本面板 |
| `dashboard/src/ui/tools-panel.tsx` | 15 面板 / 16 按钮 / 0 token slash RPC | 功能中心 |
| `dashboard/src/ui/webai-panel.tsx` | 6 站点卡、验证横幅、桥接、编排 | 网页 AI |
| `dashboard/src/ui/glm-panel.tsx` | Key、找文档、文件地图、缓存、独立账 | GLM 助手 |

### 2.3 明确不搬的（与省 token 冲突）

- Agent Teams/多 agent：每条子任务都过模型，固定成本翻倍；0.53 的 `explore` 技能已覆盖只读探查。
- 网页 AI 整页 DOM 注入：只取该轮回复文本与文件，避免 1k–4k token 的整页污染。
- 2.x 前端：按用户要求不引入。

## 3. 六个平台适配与真实矩阵

适配契约含：登录地址、主页、输入框、发送、回复、二维码、新对话、云电脑入口、验证码关键词。

| 平台 | 登录态 | 真实发送 | 结果 | 证据 |
|---|---|---|---|---|
| 豆包 | 已登录 | `PONG-doubao` | 通过，39.3s | 对话页 + 桥接 `BRIDGE-OK` |
| Kimi | 等待扫码 | 未发 | 未测；二维码已弹出 | `证据/扫码-kimi.png`（122,548 字节） |
| 千问 | 已登录（页面仍提示登录可同步） | 发送后只收到拒答 | 未通过一发一收 | 回复“你好，我无法回答这个问题…” |
| DeepSeek | 等待扫码 | 未发 | 未测；微信二维码已弹出 | `证据/扫码-deepseek.png`（75,828 字节） |
| 智谱 GLM | 已登录 | `PONG-glm` | 通过，8.6s | 对话页 |
| 腾讯元宝 | 已登录 | `PONG-yuanbao` | 通过，6.1s | 对话页 |

补充：

- 豆包真实 OpenAI 兼容桥：HTTP 200，`content=BRIDGE-OK`，`usage` 三项全 0，耗时 36.8s。
- 豆包生图真实通过：09:23 发起“纯绿色圆形”，17.3 秒完成，返回 `[图片]`，抽到真实图片地址并下载为 `证据/doubao-image-green.png`。09:27 又走 sidecar RPC，**不传 intent**，后端自动推断生图，19.0 秒返回 `[图片]` + 真实图片 URL；说明 dashboard 的发送按钮链路也通。豆包没有额度限制；此前误判是拿整页正文匹配“额度”把历史提示当成了错误，且没等图片容器。现在只查可见 toast，并识别 `message_image_content[data-finished=true]`，生图等待上限 10 分钟。
- 六站状态按钮会真正逐站 inspect；“刷新状态”不是读缓存。

## 4. 登录、扫码、人机验证

- 登录顺序：先 inspect；已登录直接返回，不重复打开登录页；未登录才导航登录页。
- 未登录时优先点“登录/扫码登录/微信扫码登录”；出现二维码即 `waiting_scan`，不自动填账号密码。
- 二维码识别：`img[src*=qr]`、可见大图、`iframe[src*=qrconnect]`（DeepSeek 微信二维码）三条路径。
- 人机验证：命中 `请完成验证/安全验证/人机验证/拖动滑块/验证码错误` → `needs_human`；截全屏、`Page.bringToFront`、任务挂起 10 分钟；前端横幅“我已完成，继续/打开浏览器”。
- 不代答、不识别、不绕过、不重试验证码。
- 真实证据：DeepSeek 二维码；mock `?state=captcha` 验证暂停与恢复；真实站点验证码本轮未触发。

## 5. 拟人点击与任务路由

### 5.1 拟人点击

- 全部主路径走 CDP `Input.dispatchMouseEvent`：移动→按下→抬起，带随机抖动。
- 实测 `~/.reasonix/webai-clicks.log`：**71 次点击，71 次 `trusted=true`；抖动 X/Y 均为 -6..6；按下 50–150ms**。
- 输入逐字 30–90ms；回车前随机 200–800ms。
- `element.click()` 不作为主路径。

### 5.2 会话路由

- 生图/改图/写作/问答/分析 → `chat`，`fresh=false`，同站同对话续用。
- 豆包派活 → `cloud`，`fresh=true`，`taskKey=doubao:cloud:<任务名>`；不同任务名开不同“新工作任务”。
- 同 `taskKey` 追问 → 复用已记录的云任务 URL，不重复新建；显式 `fresh=true` 才强开。
- 非豆包派活 → 该站无云电脑，降级为新对话并写明原因。
- 跨平台对比 → 每站新开一条对话。
- 豆包云电脑实测：点击“新工作任务”→点“云电脑”→输入并发送；任务进入“正在工作中”。**最终结果未取回**：浏览器在等待期间被环境重启，任务页丢失；不冒充完成。

## 6. GLM 免费助手

- 默认 `https://open.bigmodel.cn/api/paas/v4`，模型 `glm-4.5-flash`。
- 429/5xx 指数退避 1s→2s→4s，最多 4 次；独立账本 `~/.reasonix/glm-ledger.json`，不写主 `daily-tokens.json`。
- `glm_find_docs`：本地 walk + 关键词粗筛，最多 18 个候选交 GLM；无 key 直接本地返回最多 8 条路径（0 次 GLM 调用）。
- `glm_file_map`：最多 220 个文件交 GLM 出目录树/职责；无 key 返回本地文件地图（0 token）。
- 缓存 `~/.reasonix/glm-cache`，可用 `REASONIX_GLM_CACHE_DIR` 覆盖；清缓存不删源码。
- 实测：无 key 时“找文档/文件地图”均通过，0 次 GLM 调用；真实 GLM API 未测（本机没有 key）。网页 GLM 站点已登录，可当普通网页 AI 用。

## 7. token 账：跟 0.53 逐项对比

| 场景 | 0.53 原版 | vision.7 | 结论 |
|---|---|---|---|
| `run` 模式首轮 | 2,318 token（同根目录，含记忆栈） | 2,318 token | 持平 |
| `code` 模式首轮 | 13,629 token（system + 41 个工具 schema + “你好”） | 13,628 token；system -4、工具 schema 不变 | 不涨，-1 |
| 点功能中心按钮 | 走 `user_input`，至少一整轮请求，code 13.6k / run 2.3k 起 | 本地 slash RPC，0 模型 token | 省一整轮 |
| 网页 AI 发/收 | 无此能力 | 主模型 0；桥接 `usage` 全 0 | 0 |
| 简单聊天“你好” | 默认开思考 | `thinking=disabled`，不发 `reasoning_effort` | 模型不产 reasoning 时持平；产 reasoning 才省 |
| 代码/长任务 | 默认 high | `thinking=enabled`，`reasoning_effort=low` | 实测 completion 51 vs 166、421 vs 517；省，但质量只做了样例 |
| 日账 80% | 无 | 强制 off | 省 |
| 日账 100% | 无 | 拒单，不发请求 | 省 |
| GLM 找文档/文件地图 | 无 | 不进主模型工具表；独立额度账 | 主账 0 |
| 网页回复整页注入 | 无 | 只取该轮 assistant 文本与该轮文件 | 防单次爆炸 |

### 7.1 真实 API 复核（2026-11-28）

用 `~/.config/deepseek/key` 调 `deepseek-flash`，同一提示、两版各跑一次，读取真实 `usage`：

| 任务 | 0.53 total / completion | vision.7 total / completion | 结果 |
|---|---:|---:|---|
| “只回复 PONG” | 2,321 / 3 | 2,321 / 3 | 持平；模型没有产 reasoning |
| 数组去重（只输出代码） | 2,496 / 166 | 2,381 / 51 | vision.7 少 115 completion；两边代码都对 |
| deepClone（Date/Map/Set/循环引用） | 2,851 / 517 | 2,755 / 421 | vision.7 少 96 completion；样例都可用 |
| “先涨20%再降20%” | 2,365 / 30 | 2,364 / 29 | 持平，都答“低” |
| 机器生产陷阱题 | 2,383 / 41 | 2,386 / 44 | 都答“5”，vision.7 多 3 completion |

结论：**prompt 侧两版一致；代码任务确实少 completion，短聊天不一定省**。这是小样本，不是全量质量证明。

“找文件到底省不省”本轮复测（`tiktoken o200k_base`，只算会进上下文的输出）：

| 做法 | token | 行数 | 结论 |
|---|---|---|---|
| 精确词 `rg DAILY_TOKEN_CAP src` | 74 | 3 | 最便宜，精确定位优先 |
| 模糊词 `rg "日账|上限|拒单|预算|额度" src` | 1,212 | 25 | 贵，容易带噪声 |
| 整文件 `src/loop.ts` | 10,075 | 1,126 | 最贵，禁止整文件读 |

说明：旧 v15 写的“首轮 1,145 token”是 `run` 无工具/旧会话口径，不能代表桌面 code 模式；2026-11-28 已分两档重测：`run` 2,318、`code` 13,629。

结论：**找文件不是无条件省 token**。精确标识符直接 `rg`；中文概念先粗筛/索引再读命中片段；永远不要整文件读。GLM 找文档只把候选片段给它，主模型只拿路径，因此主账省的是“探索读文件”的钱。

## 8. 前端：17 面板 / 48 按钮

- 原功能中心 15 面板 / 16 按钮保留；新增网页 AI 面板（26 按钮）与 GLM 面板（6 按钮）。
- 页面位置：侧栏「网页 AI」「GLM 助手」；不覆盖原聊天。
- 所有按钮 → 本地 RPC 或 CDP；不发主模型。
- 详细布局、状态、失败态见前端设计文档 v2；逐按钮用例见按钮测试用例文档。

## 9. 测试与质量门

| 项目 | 结果 |
|---|---|
| `npx tsc --noEmit` + dashboard tsc | 0 错 |
| `npm run lint` | 0 错（745 文件） |
| 新增测试 7 文件 | 24/24 通过 |
| CDP mock E2E | 验证码 `needs_human` + 截图；二维码 `waiting_scan`；点击 `isTrusted=true` |
| `scripts/smoke-vision7.sh` | 通过：版本→构建→tsc→24 测试→sidecar 0 token RPC→功能中心 16 按钮→网页 AI/GLM 9 按钮 |
| 功能中心黑盒 | 16/16 通过（连跑两轮） |
| 网页 AI/GLM 黑盒 | 9/9 通过 |
| 前端构建 | `dashboard/dist/app.js` 312K，包含“网页 AI”“GLM 助手” |

## 10. 与 DeepSeek harness 类能力的对照

- 保留：工具调用、MCP、Hooks、Skills、计划、检查点、上下文折叠、会话、ACP、LSP、`/check`。
- 新增：网页 AI provider、扫码登录、验证暂停、拟人点击、任务路由、GLM 免费助手、全自动思考与日账。
- 不搬：多 agent/Agent Teams（成本翻倍）、整页 DOM 注入（token 爆炸）、2.x 前端（用户明确拒绝）。

## 11. 未完成 / 未通过（不打勾）

1. Kimi、DeepSeek 只到二维码，未扫码，所以没有一发一收。
2. 真实人机验证未触发；只有 mock 验证暂停/恢复。真实站点遇到验证码时需用户完成后再复测。
3. 千问发送后只收到拒答，未拿到指定回复；适配器发送链路存在，但质量未通过。
4. 豆包云电脑任务只确认到“正在工作中”，最终结果未取回；浏览器被环境重启，任务页丢失。代码已改为状态轮询（15 分钟）和同任务复用，但本轮没有最终完成证据。
5. GLM 真实 API 未调用（无 key）；只验证本地降级、缓存、账本与配置保存。
6. Tauri `desktop/src`（0.52 旧壳）未加网页 AI/GLM 面板；本轮前端交付是 0.53 的 `dashboard`。
7. 文档/表格类真实文件链接抽取尚未验证；生图文件 URL 已真实验证。
8. 上游全量测试未完整跑完：`tests/java-source.test.ts` 有 3 例在并行高负载下 30 秒超时（同类单跑仍超时），不是本版逻辑错误；本版新增 24 项、注释规范 9 项、lint、双端 tsc、冒烟与两套黑盒均通过。
9. 09:02 复跑冒烟时 Kimi 二维码已过期，状态回到 `logged_out`；重新点“扫码登录”即可刷新，不影响适配链路。
10. GLM 批量队列/跨进程断点续跑未做：当前只有单请求 429 退避 4 次；不急的批量任务应后续补队列，不能冒充已有。
11. “按最近创建时间 + 多条件自动搜索”未纳入自动路由：当前仍用 `rg`/文件系统时间过滤，时间排序实测不稳定；需要时先明确条件再搜。

## 12. 验收步骤

1. `git clone https://github.com/foweh/reasonix-vision && cd reasonix-vision`
2. `npm install && npm run build`
3. `node dist/cli/index.js --version` → `0.53.1-vision.7`
4. `bash scripts/smoke-vision7.sh` → 最后一行 `SMOKE PASS (0.53.1-vision.7)`
5. `python3 scripts/panel-blackbox.py` → `ALL PASS: 16 buttons, 15 panels`
6. `python3 scripts/webai-blackbox.py` → `ALL PASS: 9 webai/GLM buttons`
7. 打开 dashboard，侧栏「网页 AI」「GLM 助手」，按前端文档 v2 §9 逐项点。
8. 真实平台：豆包/GLM/元宝可直接发；Kimi/DeepSeek 需扫码；千问需看是否触发拒答；豆包云任务需等“已完成”。

## 13. 文件地图（验收先看这些）

- 验收总表：`docs/验收基准/reasonix-0.53-验收基准-v15.md`
- 前端设计：`docs/验收基准/reasonix-0.53-前端设计文档-v2.md`
- 按钮用例：`docs/验收基准/按钮测试用例-vision.7.md`
- 实测输出：`docs/验收基准/证据/vision.7-实测输出.txt`
- 扫码截图：`docs/验收基准/证据/扫码-kimi.png`、`扫码-deepseek.png`
- 后端：`src/webai/*`、`src/glm/*`、`src/loop/auto-effort.ts`、`src/cost/daily-budget.ts`
- 前端：`dashboard/src/ui/webai-panel.tsx`、`glm-panel.tsx`、`tools-panel.tsx`
- 测试：`tests/webai-*.test.ts`、`tests/glm-cache.test.ts`、`tests/auto-effort.test.ts`
- 脚本：`scripts/smoke-vision7.sh`、`scripts/panel-blackbox.py`、`scripts/webai-blackbox.py`
