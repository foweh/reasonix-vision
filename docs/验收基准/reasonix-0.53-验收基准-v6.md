# Reasonix 0.53 验收基准 v2（含全部需求台账）

> 这是唯一验收依据。v1（`reasonix-0.53-前端设计文档-v1.md`，只读）保留为初版设计，本文件在其之上补齐你后来提的每一条要求。
> 验收方式：按 §1 台账逐条打勾，每条都要有"证据"栏里说的原文输出，口头"我验过了"不算。

---

## 1. 需求台账（你提的每一条都在这里）

| 编号 | 你的原话 / 要求 | 验收判据 | 当前状态 | 证据 |
|---|---|---|---|---|
| R1 | "老老实实使用 0.53，其他功能接上" | 所有改动都在 `desktop-v0.53.0` 源码上；不出现 2.x 前端代码 | ✅ 遵守 | 版本号 `0.53.1-vision.5`；`dashboard/` 无 2.x 文件 |
| R2 | "2.x 版本的前端你别想了，我不可能给你" | 仓库内无 2.x UI 代码、无引用 | ✅ 遵守 | `grep -r "frontend-next"` 为 0 |
| R3 | "后端功能都要保留" | 命令表条数只增不减；不改命令语义 | ✅ | `src/cli/ui/slash/commands.ts` 命令表（新增 `/image`、`/check`） |
| R4 | "多出的功能必须加上前端按钮" | 15 个面板逐个可点，空态/失败态齐全 | ⬜ 待做 0/15 | 设计见 §7，代码未动 `dashboard/` |
| R5 | "要证明比 0.53 更省 token" | 首轮不涨；点面板 0 模型调用 | 🟡 部分 | 自动档位已生效（见 R8）；面板未做 |
| R6 | "真的能完成项目，不能让质量变低" | 三层测试 + 类型检查 + 构建全过 | ✅ | 见 §6 |
| R7 | "要么就是漏（off），要么就是关闭思考，这个全程全自动" | 不选档；闲聊→off、写码→low | ✅ 已实现 | 见 §4 |
| R8 | "不要出现美元，我要人民币" | 所有用户可见金额为 `¥`，无 `$`/USD | ✅ 已实现 | 见 §3 |
| R9 | "参考 DeepSeek Harness 还有其他版本的优点，后端都加了，前端也要有按钮" | `code_nav`、`/check` 后端在，前端有入口 | 🟡 后端✅ 前端⬜ | 见 §5 |
| R10 | "GitHub 上写了全局规则、查文件查代码方法、写代码规则和对应工具" | 按其条文执行，可指到文件与行 | ✅ 已核对 | 见 §5 |
| R11 | "找文件、找代码怎么找？要符合哪些规定" | 先索引 `find`，不 grep 全文/逐行读 | ✅ 有标准 | 见 §6 |
| R12 | "项目要符合哪些规定" | 企业标准强制项全过（audit 13/13） | ✅ | `ecoloop audit` 输出 |
| R13 | "文档放非临时、不会被删的位置，验收看这份" | 位于项目主目录 `验收基准/`，只读 + 校验和 | ✅ | 本文件同目录 `校验和.txt` |
| R14 | "交付默认不打包 Zip，除非明确要求" | 交付用单文件/tgz/直链，不额外套 zip | ✅ 遵守 | 本会话交付 |
| R15 | "超过 30MB 给直链，不给附件卡片" | 大文件走 URL | ✅ 遵守 | 7.5M 包也给直链 |
| R16 | "聊天里给我的东西要能一条命令装好" | 安装命令一行可复制 | 🟡 待前端包 | tgz 可 `npm i -g` |
| R17 | "要能顺利调用网页版 AI 豆包" | 打开/复用登录态 → 发消息 → 收到回复，端到端一条通 | 🟡 扩展已有，Reasonix 未接 | 见 §11 |
| R18 | "等 AI 人机验证顺利在桌面弹出对应验证题目让用户来完成" | 检测到验证 → 桌面弹通知 + 弹出题目页（原样截取）→ 用户完成后自动继续；不绕过验证 | ✅ 扩展已实现 / ⬜ Reasonix 集成 | `background.js:369`、`captcha.html`、`captcha.js` |
| R19 | "并能接受对应 AI 消息" | 回复完整回传、落盘、可回放；流式不截断 | ✅ 扩展已实现 / ⬜ Reasonix 集成 | `content/relay.js` |

状态图例：✅ 已满足 / 🟡 部分 / ⬜ 未做。

---

## 2. 三条硬约束（不满足任一条，整体不通过）

1. **后端零删改语义**：只允许"新增入口/新增能力"，不允许改已有命令的参数语义与返回结构。
2. **token 只降不升**：首轮空载必须仍是 1,145 token（0.53 实测基线）；新增 UI 不得写入 system 提示、不得把本地动作转成模型回合。
3. **质量门全绿**：`typecheck`（src 无错）+ `vitest` + `tsup build` + `ecoloop audit`（13/13）。

---

## 3. 人民币专章（R8）

**内部与外部两层，写清楚免得以后又混：**

- 内部账本与价目表仍是 USD（`src/telemetry/stats.ts`，DeepSeek 官方美元价）。**不外露**。
- 对外一切金额走 `formatCost()`：默认货币 CNY，符号 `¥`，换算常数 `USD_TO_CNY = 7.2`。
- 改到的位置：
  - `reasonix run` 结尾：`cost:¥0.000014`（原 `cost:$0.000002`）
  - `reasonix replay`：成本与 Claude 等价金额都用 `¥`
  - `/budget`：输入人民币（`/budget 5` = ¥5，`/budget ¥12.5` 也认），内部换算成 USD 存账
  - `--budget <cny>` 参数、`/status` 成本与预算行、预算 80%/100% 提示、zh-CN/EN 帮助文案
  - `handlers/model.ts` 的预算展示、`observability.ts` 的状态栏

**验收判据（三条命令，自己跑）**

```sh
grep -rn 'cost:$' src            # 必须 0 行
grep -rn '"--budget <usd>"' src  # 必须 0 行
node dist/cli/index.js run --no-config -m deepseek-v4-flash "你好"   # 必须打印 ¥
```

**实测**：`— turns:1 cache:0.0% cost:¥0.000014 save-vs-claude:96.3%`

---

## 4. 自动档位专章（R7）

**规则（全部自动，用户不选）：**

| 输入类型 | 档位 | 请求体 |
|---|---|---|
| 问候、谢谢、短问句、无代码信号的一行话 | `off` | 不发 `reasoning_effort`，`thinking.type=disabled` |
| 代码、报错、重构、多行、≥120 字 | `low` | `reasoning_effort=low`，`thinking.type=enabled` |
| 手动指定 | 尊重手动 | `high`/`max` 只在显式要求时 |

**实现位置**：`src/loop/auto-effort.ts`（分类器）、`src/loop.ts`（每轮判档 + 日账闸）、`src/cost/daily-budget.ts`（12 万/天，80% 强制 off，100% 拒单）。

**验收判据**：本地假服务抓请求体，两条：

- `你好` → `reasoning_effort` 缺失、`thinking.type=disabled`
- `帮我修一下 src/loop.ts 的 TypeError` → `reasoning_effort=low`、`thinking.type=enabled`

**已实测**，两条均符合。

**兜底开关**：`REASONIX_AUTO_EFFORT=0` 可退回旧的手动档（不改变默认行为）。

---

## 5. GitHub 里的规则（R9 / R10）——原文位置与执行方式

我按仓库里的原文核对，不是转述传闻。共四份，职责不同：

### 5.1 全局规则（写给模型的系统提示）
`src/code/prompt.ts` 的 `CODE_SYSTEM_TEMPLATE`，硬条款：

- **Cite or shut up**：关于本仓库的每个事实都要带文件/行引用，断链会红删线打 ❌。
- **否定断言必须先搜**：说"X 不存在"之前先 `search_content`，搜不到就把查询语句一起写上。
- **工具选择**：`submit_plan` 用于多文件重构/架构变更（调用后必须停），`ask_choice` 用于让用户二选一（不许在正文里列选项），`todo_write` 用于 3+ 步任务（同时只能一个 in_progress）。
- **plan 模式**：写操作与未允许的 shell 会被 dispatch 弹回，必须先 `submit_plan`。
- **子代理纪律**：默认不派；只有真并行（2+ 独立调查）或上下文爆炸（>10 次读文件只要结论）才派。
- **编辑门**：`edit_file`/`write_file` 受 `review`/`auto`/`yolo` 模式约束；用户拒绝后不许换工具绕。

### 5.2 查文件、查代码方法
- `src/prompt-fragments.ts` 的 `NEGATIVE_CLAIM_RULE`：有检索工具就先搜；搜不到要以查询为证；没工具就明说"没验证"。
- `REASONIX.md`「Watch out for」：`SEARCH must match byte-for-byte`（`src/code/edit-blocks.ts` 强制逐字节匹配，尾随空格/缩进错即失败）。
- Dashboard 覆盖口径：`dashboard/PARITY.md`——`panel` / `chat-box` / `tui-only` 三级，20 条有面板、38 条只能打字、5 条 TUI 专属。

### 5.3 写代码必须遵守的
- `REASONIX.md`「Conventions」：显式 `import type`、只用命名导出、vitest `describe/it`、`strict` + `noUncheckedIndexedAccess`、工具必须接受 `ToolCallContext`（含 abort signal）。
- `REASONIX.md`「Watch out for」：`dist/` 不许手改、`.reasonix/semantic/` 不许手改、动 `src/loop.ts`/`src/repair/`/`src/tools/`/`src/mcp/` 影响所有会话必须先测。
- `src/code/prompt.ts`「Editing files」：SEARCH/REPLACE 必须逐字节命中；拒绝后不许换工具偷渡。

### 5.4 对应工具（名字即契约）

| 场景 | 工具 |
|---|---|
| 读文件（大文件带 range） | `read_file` |
| 全文/符号检索 | `search_content` |
| 精确跳定义/找引用/悬停 | `code_nav`（LSP，本地） |
| 改文件 | `edit_file`（SEARCH/REPLACE）/ `write_file` |
| 跑命令 | `run_command` |
| 本地质量门 | `/check typecheck\|lint\|test`（0 token） |
| 计划/选择/待办 | `submit_plan` / `ask_choice` / `todo_write` |
| 复用流程 | `skill` |

**执行结论**：本项目所有代码改动按上述条款做（含"改完必测、dist 不手改、检索先于断言"）；`code_nav` 与 `/check` 就是 5.4 里那两个 0 token 工具，后端已接，前端按钮待做。

---

## 6. 项目规定与找文件标准（R11 / R12）

**找接口**：`api/README.md` → `api/registry.json` → 对不上源码即 `api:registry-fresh` 失败；登记册只能 `ecoloop api --write` 生成。

**找代码**：一律 `ecoloop find "中文词"`，三路证据打分（文件名 45 / 符号 30+ / ripgrep 命中 12+ / 新旧 0–8），默认近 12 个月；**不许 grep 全文、不许逐行读**。

**强制项**：固定目录契约、接口登记册、`lint` 三项 + ESLint 分工、`lint-baseline` 只删不加、三层测试（白盒/黑盒/冒烟跑在 tar.gz 上）、错误必须 `{error, kind}`、路径防 `..`、写盘原子、密钥零明文、README 覆盖式 + STATE 交接卡 + ADR、SemVer 同步、不可撤回操作先备份、上线四条提醒。

**当前证据**：`ecoloop audit` → `13/13 通过；强制项全过`；`api:registry-fresh` 24 个接口指纹一致；历史债 77 条冻结；ESLint 0 报错；版本 0.10.2 同步。

---

## 7. 前端 15 面板（R4 / R5 / R9）

| # | 面板 | 后端来源 | 点击 token |
|---|---|---|---|
| 1 | 成本条（本轮/今日/估算，80% 橙、100% 红并禁发） | `/cost` + 日账 | 0 |
| 2 | 用量页 | `/stats` | 0 |
| 3 | 一键校验 | `/check` | 0 |
| 4 | 代码导航 | `code_nav`（本地 LSP） | 0 |
| 5 | 体检 | `/doctor` | 0 |
| 6 | 文件/符号检索 | 本地索引 + ripgrep | 0 |
| 7 | 任务页 | `/jobs` `/logs` | 0 |
| 8 | 上下文条 | `/context` | 0 |
| 9 | 记忆 | `/memory` | 0 |
| 10 | Skills | `/skill` | 0 |
| 11 | Hooks | `/hooks` | 0 |
| 12 | 计划 | `/plans` `/plan` | 0 |
| 13 | 回退 | `/checkpoint` `/undo` `/restore` `/replay` | 0 |
| 14 | 截图入口 | `/image` + 剪贴板取图 | 图片按 1,024 计 |
| 15 | 会话导入导出 | `session_import` / `session_export` | 0 |

**核心机制（省钱的根）**：新增 `{cmd:"slash"}` 本地 RPC，按钮复用后端命令注册表；现在 Web 端把 `/xxx` 当聊天发给模型（`desktop.ts:2833`），一次 3k–8k token，接完后为 0。

**验收判据**：点击面板期间账本 token 不增；15 个面板空态/失败态可复现；首屏 <1s、bundle 增量 <60KB。

---

## 8. 已交付与待交付

**已交付（可验）**

| 版本 | 内容 | 证据 |
|---|---|---|
| `0.53.1-vision.3` | 看图（剪贴板/`/image`）、`code_nav`、`/check`、会话 meta 原子写、yolo 默认 | 功能归属清单 |
| `0.53.1-vision.4` | 全自动档位（off/low）、日账 12 万（80% off / 100% 拒单）、默认 effort 改 low | 两条请求体实测 |
| `0.53.1-vision.5` | 全部金额人民币化 | `cost:¥0.000014` |

包：`reasonix-0.53.1-vision.5.tgz`（7.5M），`npm i -g ./reasonix-0.53.1-vision.5.tgz` 一条命令可装。

**待交付**：前端 15 面板（设计已定，代码未动）。

---

## 9. 风险与已修口径冲突

| 冲突 | 处理 |
|---|---|
| §2.7 写"默认 medium 更省" vs 花钱纪律"上限 low" | 已改 §2.7 加废止说明 + ADR `0008` |
| vision.2 默认 `high + thinking` vs 上限 `low` | vision.4 已改 `low` |
| 自动档位只写在文档、代码没实现 | vision.4 已实现并测试 |
| Web 端斜杠当聊天发模型 | 前端迭代 1 修（本地 RPC） |

---

## 10. 验收签字表（逐条勾，缺一不通过）

- [ ] R1 底座是 0.53，无 2.x 代码
- [ ] R3 后端命令表条数不减
- [ ] R4 15 个面板可点（0/15 → 15/15）
- [ ] R5 首轮仍 1,145 token；点面板 token 不增
- [ ] R6 `typecheck` / `vitest` / `tsup` / `audit` 全绿
- [ ] R7 两条请求体证据（off / low）
- [ ] R8 三条人民币判据命令全过
- [ ] R9 `code_nav`、`/check` 前端有按钮
- [ ] R10 §5 条文逐条对照，无违反
- [ ] R11 找代码只用 `find`，无 grep 全文
- [ ] R12 `audit` 13/13
- [ ] R13 本文件只读、校验和一致
- [ ] R14 / R15 交付形态合规
- [ ] R16 安装一条命令完成


---

## 11. 网页版豆包接入（R17–R19）

### 11.1 现状：EcoLoop 扩展里已经有了

| 能力 | 实现位置 | 现状 |
|---|---|---|
| 豆包站点适配（找输入框、找回复、切"专家/普通"模式） | `extension/adapters/index.js:10`（`doubao`）、`extension/sites.js:8`（host `doubao.com`、`freshUrl https://www.doubao.com/chat/`） | ✅ |
| 代发消息（像人一样逐字输入 + 发送） | `extension/content/relay.js`（`ecoloop.send`） | ✅ |
| 人机验证检测 | `relay.js:36 captchaRect()`：命中"请选择所有/拖动/安全验证/人机验证/验证码/为了你的账号安全/请完成验证" | ✅ |
| 桌面弹出验证题目 | `background.js:369` 系统通知 + `captcha.html` 弹窗（带 `shootCaptcha()` 截取验证区域图片） | ✅ |
| 暂停 + 完成后自动继续 | `background.js:278 humanNeeded()` 存 `needsHuman`，任务挂起，验证消失后恢复 | ✅ |
| 接收 AI 回复 | `relay.js` 等回复落到消息节点后回传 background → 本地服务 | ✅ |

**这就是为什么 R18/R19 标"扩展已实现"**：它不是纸面计划，是 0.10.2 里已经在跑的代码。桌面弹的是系统通知 + 一个独立验证页（截图 + "完成后自动继续"提示），不是把整页浏览器抢到前台。

### 11.2 还缺的一段：Reasonix 侧没接

现在的链路是 `扩展 ↔ EcoLoop 本地服务`，Reasonix 只当"被投递的后端"。要做到你说的"Reasonix 能顺利调用网页版豆包"，需要在 0.53 里加一个 **web provider**：

1. **会话**：本地服务暴露 `POST /api/web/send`（站点、提示词）→ 扩展代发；
2. **等待**：`GET /api/web/status` 轮询或 SSE，拿 `captcha` / `reply` / `error`；
3. **验证**：收到 `kind=captcha`，Reasonix 只做两件事——把桌面通知和验证页拉起（复用 `captcha.html`），并**阻塞**该任务，绝不自己点、不猜答案；
4. **回传**：验证通过后扩展自动续跑，回复文本以 `role:"assistant"` 注入会话，参与后续推理；
5. **成本**：整条链路是本地 DOM + HTTP，**模型调用 0 次**；只有"把回复当作上下文继续推理"那一步才花 token，且受 §4 的日账与自动档位管。

### 11.3 验收判据（端到端一条）

- [ ] 桌面已登录豆包，Reasonix 发"用一句话介绍你自己"，**20 秒内**收到回复并落盘
- [ ] 人为触发一次验证（或等它自然出现）：桌面出现通知 + 验证页，题目截图与浏览器内一致
- [ ] 验证未完成时任务停在 `needsHuman`，不重试、不绕过、不计费
- [ ] 用户完成后 ≤5 秒自动继续，回复完整
- [ ] 全程账本 token 增量 = 0（除了后续推理）
- [ ] 断网/站点改版：报 `{error, kind:"input"}` 之类可读原因，不静默失败

### 11.4 明确不做（合规红线）

- 不自动破解、不代答任何验证题；只做"检测 + 弹给用户 + 等待"
- 不伪造登录态、不盗用 cookie
- 不在用户不知情时后台批量刷网页版 AI

---

## 12. 实测记录（2026-11-27 23:2x，云端 VM 上的真实豆包账号）

### 12.1 网页版豆包：能发、能收（R17 / R19 的浏览器层）

- 环境：本机 Chrome 已登录豆包（侧栏可见历史会话：小米互联项目包交付、所有项目规则制定、GitHub 整理助手等）
- 操作：在 `https://www.doubao.com/chat/` 的 ProseMirror 输入框写入"用一句话介绍你自己"，回车发送
- 结果（页面原文，未改写）：
  > 我是豆包，由字节跳动基于 Seed 大模型独立研发，能陪你聊天、帮你创作和解决各类问题。
- 时间戳：今天 23:28；会话标题自动变成"介绍自己"
- 结论：**浏览器层调用网页版豆包并接收回复，实测通过**

### 12.2 EcoLoop 中继接口：可用

- `PORT=8791 node server/cli.js serve` 起服务
- `GET /health` → `200`
- `GET /api/relay/job?id=nope` → `{"error":"unknown job"}`（可读错误，不是静默失败）
- `POST /api/relay/resume {"site":"doubao"}` → `{"resumed":true,"site":"doubao","released":0}`

### 12.3 没测到的两段（如实记）

1. **扩展自动代发链路**：云端这台 Chrome 不允许重启/重载扩展（浏览器接管规则禁止 launch/restart），因此 `content/relay.js` 的 `ecoloop.send` 没有被真实触发；它是用浏览器自动化手工等价完成的。
2. **人机验证弹窗**：豆包这次没有触发验证，验证无法人为强制出现。`captchaRect()` 的识别条件、`background.js:369` 的通知、`captcha.html` 的弹窗都只做了代码核对与静态检查，**没有真实弹窗截图**，所以 R18 仍标"代码已实现、待真实验证"。

### 12.4 下一步（需要一次真实触发）

在装有 EcoLoop 扩展的机器上跑一单，直到验证自然出现；或在扩展里人为把 `captchaVisible()` 的判定喂一个含"请完成验证"的弹窗页面做演练。两者都要留下：通知截图、`captcha.html` 截图、`needsHuman` 状态、用户完成后 `resumed:true` 的回执。

---

## 13. 增量要求登记（2026-11-27 夜，用户逐条追加）

> 本章是"活账"：用户每发一条消息，先把要求登记到这里，再动手。后面写到哪一步，就在对应条目下追加"做到什么程度"。

### R20 拟人点击（新增，硬性）

- 任何点击都必须模拟用户点击，不允许直接 `element.click()` 了事。
- 必须带随机抖动：落点坐标在元素内随机偏移、按下前有鼠标移动轨迹、按下与抬起有 30–120ms 随机间隔、两次点击之间随机停顿。
- 优先级：`isTrusted` 的真实输入（浏览器调试协议 `Input.dispatchMouseEvent`）> 合成 Pointer/Mouse 事件序列 > 元素原生 click（仅作最后兜底，且要留日志标记"未拟人"）。
- 打字已按 30–90ms 逐字；回车前 200–800ms 随机等待；这些保留。

### R21 每个平台都要实测（新增，硬性）

- 覆盖 6 个：豆包、Kimi、千问、DeepSeek、智谱 GLM、腾讯元宝。
- 每个平台至少测：能打开、能识别输入框、能发一条、能收回一条、登录态是否具备。
- 没登录/被风控的，标"未测"并写清原因，不许拿别的平台的通过结果冒充。

### R22 新建对话的决策权（新增，硬性）

- Reasonix 必须自己判断"这一单要不要新开对话"，而不是每条都新开或全程一个会话。
- 生成图片/普通问答 → 对话模式，可以在同一条对话里连续做。
- 给豆包派"要动手做事"的任务 → 云电脑（工作）模式。
- 不同类型的任务 → 各开一条独立的云电脑会话，任务之间不共享上下文；同一类型、同一条任务的后续追问 → 留在原会话。

### R23 模式路由表（新增）

| 任务类型 | 站点模式 | 是否新开 |
| --- | --- | --- |
| 生图 / 改图 | 豆包 对话 | 否（同一条对话连续做） |
| 写作 / 问答 / 分析 | 豆包 对话 | 否 |
| 派活：做文件、跑代码、装环境 | 豆包 云电脑（工作） | 是，按任务类型各开一条 |
| 跨平台对比 | 各站点 对话 | 每个平台各一条 |
| 其他站点的一切任务 | 该站点 对话 | 按任务类型分 |

### R24 登记纪律（新增，流程）

- 用户每回一条消息，先把新增/变更的要求写进本 md，再开始改代码或测试。
- 不许只在聊天里答应、文档里没有；验收时以本 md 为准。
- 本 md 只追加、不改历史；要改口径另出下一版。

### 当前执行状态（随进度更新）

- R20：待改（点击集中在 `adapters/index.js` 的 `clickFresh`、`relay.js` 的 `ensureMode` / 发送按钮，共 5 处，全部要换成拟人点击）
- R21：待测（云端这台 Chrome 目前只确认豆包已登录；其余 5 个平台的登录态要先探明）
- R22 / R23：待改（现有 `modeFor(intent)` 只有 chat/cloud 两档，没有"任务类型 → 独立会话"的映射，需要新增 router）

---

## 14. GLM 的定位与多种用途（2026-11-27 夜，用户追加）

### R25 GLM 不能只当"一个可选的模型"，要当"廉价助手"用起来

- 依据：`ecoloop/docs/企业标准.md` 第 120 行把 GLM 定死为 `glm-4.5-flash` + `thinking{type:enabled,budget_tokens:35}`，"不给选"；`docs/决策/0004` 写明它的定位是"听话的执行者"。
- 用户指出的两个具体用途（必须落地，不许只写不做）：
  1. **快速找文档**：先从一堆仓库/文档里定位"该读哪几个文件、哪几段"，再让主模型读。省的是主模型的探索 token，不是让 GLM 去写代码。
  2. **给系统文件做地图**：扫目录 → 产出文件地图（目录树 + 每个文件一句话职责 + 入口/配置/生成物标记），供人和 Reasonix 后续按图索骥；对应仓库规定的"覆盖式 README + 事件图 + 文件地图"。
- 约束：
  - 只走 flash + 思考 35，不许用 glm 的高档位；辅助调用单独记账，不混进主对话账。
  - 结果要落盘缓存（文档索引、文件地图），同一目录第二次直接读缓存，不重复花钱。
  - GLM 只给"候选与摘录"，最终判断与写代码仍由主模型负责；它说错了不能直接信。
- 现状：0.53 没有 glm provider，需要新增 OpenAI-compat 配置（`open.bigmodel.cn`）+ 两个辅助能力（`glm_find_docs`、`glm_file_map`），并接到前端按钮/命令。
- 待补：用户提到"GitHub 全局规则文档"里写过 GLM 的多种用途；本地三份仓库副本（0.53 源码、EcoLoop、harness）检索不到这段原文，只检索到企业标准与 ADR 0004。等拿到那份文档的仓库/路径后，把原文条款逐条补进本节。
