# Reasonix 0.53.1-vision.8 验收清单

> 这份清单是 `docs/验收基准/reasonix-0.53-外包监工方案-v1.md` 的执行结果。验收时按本清单逐条核对；做到的写“通过”，没做到的写“未通过”，不把“能跑”冒充“全部完成”。
>
> 底座：`desktop-v0.53.0`；版本：`0.53.1-vision.8`；不使用 2.x 前端；金额只用人民币，不出现美元符号。

## 1. 本轮做了什么

在 0.53 原有后端上新增「单监工 + 豆包云电脑外包」：简单绿地网页任务交给豆包云电脑生成，豆包返回完整前端和后端；0.53 负责分类、发单、取产物、落盘、6 项本地审查、失败退回一次、通过后提交 Git。真实云电脑结果仍待补。网页 AI 面板新增「外包监工」区，含 5 个按钮。

代码位置：

| 模块 | 路径 | 作用 |
|---|---|---|
| 分类 | `src/delegation/classify.ts` | 简单绿地 → `delegate`；仓库/复杂 → `self` |
| 发单 | `src/delegation/brief.ts` | 固定交付契约，压成单行避免网页 AI 拆消息 |
| 产物 | `src/delegation/artifacts.ts` | 从 DOM 代码块或围栏代码块解析；防路径穿越；新目录落盘 |
| 审查 | `src/delegation/review.ts` | HTML/CSS/JS/后端冒烟/README/外链 6 项，0 模型 token |
| 提交 | `src/delegation/commit.ts` | 审查通过才 `git add` 指定目录并提交 |
| 服务 | `src/delegation/service.ts` | 串起分类→豆包→落盘→审查→结果 |
| RPC | `src/cli/commands/desktop.ts` | `delegation_delegate/review/commit` 与 `delegation_*` 事件 |
| CLI | `src/cli/index.ts` | `reasonix delegation "<任务>" --site doubao --dir ...` |
| 前端 | `dashboard/src/ui/webai-panel.tsx` | 「外包监工」区 5 按钮、状态、文件列表 |
| 协议 | `dashboard/src/protocol.ts`、`dashboard/src/App.tsx` | 命令与事件、状态落盘 |
| 测试 | `tests/delegation-*.test.ts(x)` | 分类、解析、审查、服务、面板按钮 |
| 冒烟 | `scripts/smoke-vision8.sh` | 版本、构建、类型、测试、RPC、两套黑盒 |

## 2. 用户要求逐条对照

### 2.1 底座与范围

| 要求 | 状态 | 证据/说明 |
|---|---|---|
| 基于 0.53，不换 2.x 前端 | 通过 | `package.json` 版本 `0.53.1-vision.8`；`desktop-v0.53.0` 为底座 |
| 0.53 后端功能保留 | 通过 | 原有 `desktop`、`webai_*`、GLM、斜杠命令、17 个面板/48 个按钮未删 |
| 前端有对应按钮 | 本轮通过 | 网页 AI 面板新增 5 个外包监工按钮；原 6 站点按钮保留 |
| 金额只显示人民币 | 通过 | 本轮未引入美元；文档金额只用人民币 |
| 验收看 MD | 通过 | 本文件 + `reasonix-0.53-外包监工方案-v1.md` |

### 2.2 外包监工

| 要求 | 状态 | 证据/说明 |
|---|---|---|
| 简单任务交给豆包 | 通过 | `classifyDelegation("做个生日快乐的网站…")` 返回 `delegate`；真实 CLI 任务已走豆包 |
| 0.53 主要做审查，不重写主体 | 通过 | 审查为本地 6 项；未让 0.53 生成前端/后端 |
| 豆包只做自包含绿地 | 通过 | 仓库信号（改/现有/登录/数据库/支付/部署等）→ `self` |
| 新开云电脑任务，不走对话 | 代码已改，真实未过 | `mode:"cloud"`、`intent:"task"`、`fresh:true`；旧的生日网站真实样本是对话模式，不能冒充云电脑 |
| 完整前后端 | 通过（对话模式样本） | 真实返回 `index.html`、`styles.css`、`server.js`、`README.md`，6 项全过；不是云电脑证据 |
| 落盘不覆盖 | 通过 | `delegations/<slug>`，同名加 `-2`；路径穿越拒绝 |
| 审查 6 项 | 通过 | HTML/CSS/JS/后端 200/README/外链；真实样本全过 |
| 失败退回一次 | 通过（逻辑） | 前端「退回重做」带失败项；未对失败样本做第二次真实重试 |
| 通过才提交 | 通过 | `commitDelegation` 先审查；未通过返回原因，不提交 |
| 人机验证暂停 | 通过（沿用现有） | 发送前/轮询中检查验证码，`waitForHuman`；本轮未触发真实验证 |
| 拟人点击 + 随机抖动 | 通过（沿用现有） | 所有发送/新对话/输入走 CDP；点击日志 `trusted=true`、抖动 ±6、按下 50–150ms |

### 2.3 真实实测

| 项目 | 状态 | 说明 |
|---|---|---|
| 豆包真实外包 | 通过 | 任务：`做个生日快乐的网站，给我代码，前端和后端都要`；耗时 65,842 毫秒；4 文件；6 项审查 PASS |
| 豆包生图 | 通过（此前） | 真实绿色圆 17.3 秒返回图片 URL；证据见 `证据/doubao-image-green.png` |
| 豆包云电脑 | 未通过/未取回 | 代码已改为 `mode:"cloud"`；此前最终结果因浏览器重启丢失，本轮没有新的云电脑 4 文件证据 |
| Kimi | 通过 | 手机号登录完成，真实回复 `PONG` |
| DeepSeek 网页版 | 通过 | 手机号入口发码，真人机验证后进入已有账号，真实回复 `PONG` |
| 千问 | 通过 | 手机号登录完成，真实回复 `PONG` |
| 智谱 GLM 网页版 | 跳过 | 用户明确要求直接跳过，不用 |
| 腾讯元宝 | 已登录，待回归 | 有历史会话；本轮未单独确认新消息 |
| 真实人机验证 | 部分 | DeepSeek 本轮真实出现“点最小黄色圆柱体”，用户接管后通过；尚未固化成可重复状态机证据 |
| 每个平台不同新对话路由 | 部分 | 豆包已按 `fresh:true` 新开；Kimi/DeepSeek/千问/元宝未跑单页分流 |

### 2.4 token

| 要求 | 状态 | 说明 |
|---|---|---|
| 外包链路主模型 0 token | 通过 | 豆包网页执行，0.53 审查全本地；CLI 结果没有模型调用 |
| 不把豆包整页塞进上下文 | 通过 | 只解析该轮 DOM 代码块；审查只读文件 |
| 比 0.53 自己写省 | 设计上通过，实测未全量 | 0.53 自己写要生成前端+后端；外包只落盘+6 项本地检查。真实 token 对比样本见 `证据/token-live-1128.txt`，不是本任务的逐字 transcript |
| 思考档/日账保留 | 通过（沿用现有） | `src/loop/auto-effort.ts`、`src/cost/daily-budget.ts` 未删 |

### 2.5 工程门

| 要求 | 状态 | 证据 |
|---|---|---|
| 后端 typecheck | 通过 | `npx tsc --noEmit` 0 错 |
| 前端 typecheck/build | 通过 | dashboard tsc 0 错；`dashboard/dist/app.js` 含“外包监工” |
| 单元测试 | 通过 | 定向 13 个测试文件 46/46；全量 3874 通过、9 跳过、309 个测试文件全过；`java-source` 42/42 |
| `smoke-vision8.sh` | 通过 | 输出 `SMOKE PASS (0.53.1-vision.8)` |
| 功能中心黑盒 | 通过 | 16 按钮 / 15 面板 |
| 网页 AI + 外包审查黑盒 | 通过 | 10 按钮，含 `delegation_review`；GLM 适配保留但不参与路由 |
| 每个按钮用例 | 通过（外包 5 按钮） | `docs/验收基准/按钮测试用例-vision.8.md` |
| 源码、测试、证据、MD 上传个人仓库 | 待提交 | 本文件写完后连同代码提交 `foweh/reasonix-vision` |

## 3. 真实样本证据

- `证据/delegation-live-v8.json`：CLI 真实输出，`mode=delegate`、4 文件、6 项检查 `passed=true`、耗时 65,842 毫秒。
- `证据/delegation-live-birthday/`：真实生成的 `index.html`、`styles.css`、`server.js`、`README.md`。
- `证据/smoke-vision8-latest.log`：本轮完整冒烟日志，最后一行 `SMOKE PASS (0.53.1-vision.8)`。
- `证据/doubao-image-green.png`：此前真实生图证据（不是本轮外包）。
- `证据/扫码-kimi.png`、`证据/扫码-deepseek.png`：二维码已过期，只能证明到过扫码页，不能证明登录成功。

## 4. 验收命令

```bash
cd reasonix-vision7
npx tsc --noEmit
npx tsc --noEmit -p dashboard
npx vitest run tests/delegation-classify.test.ts tests/delegation-artifacts.test.ts tests/delegation-review.test.ts tests/delegation-service.test.ts tests/delegation-panel.test.tsx
bash scripts/smoke-vision8.sh
python3 scripts/panel-blackbox.py
npx vitest run tests/java-source.test.ts
python3 scripts/webai-blackbox.py
node dist/cli/index.js delegation "做个生日快乐的网站，给我代码，前端和后端都要" --site doubao
```

预期：最后一条输出 `passed: true`，并给出 `delegations/<slug>` 与 6 项 PASS；若豆包缺文件，输出 `passed: false`，不落盘冒充、不提交。

## 5. 仍没做到的（验收时必须看到）

1. **Kimi/DeepSeek/千问已完成手机号登录并真实回 `PONG`；元宝已登录但未单独确认新消息；GLM 按用户要求跳过，不能写“6 平台全部实测通过”。**
2. **真实人机验证只出现过一次（DeepSeek“点最小黄色圆柱体”，用户接管后通过）**；应用尚未把这次 handoff 固化成可重复状态机证据。
3. **豆包云电脑结果没有取回**；本轮外包只走对话模式，云电脑仍是未完成项。
4. **0.53 的 AI 审查回合没有单独调用**；当前审查是本地确定性检查，0 模型 token。若验收要求“模型也读一遍关键片段”，需要再加一次短回合，成本会上升。
5. **失败退回只做了逻辑和按钮**；没有拿一个真实 FAIL 样本跑第二次豆包。
6. **每次不同任务新开云电脑**：本轮只验证豆包对话新开；其他平台和云电脑的新开策略未逐一实测。
7. **按钮级全量 UI 自动化**：外包 5 按钮有 jsdom 测试；原 17 面板的 48 按钮沿用上一轮黑盒，不是本轮逐一点击。
8. **质量未全量证明**：真实生日网站通过 6 项本地检查，但那是对话模式；云电脑模式、人工逐像素、跨浏览器仍未验收。
9. **手机号登录自动化未实现**：Kimi/DeepSeek/千问本轮是浏览器手工/半自动登录；`webai_login` 仍是扫码优先。
10. **额度判断与转交链未实现**：没有 `quota_exhausted` 状态机、没有网页 AI 转交、没有 0.53 `-self` 接管。
11. **单页分流未实现**：Kimi/DeepSeek/Qwen 单 HTML 的 5 项审查契约还没落到代码。
