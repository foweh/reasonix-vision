# Reasonix 0.53.1-vision.8 按钮测试用例

> 本轮新增「网页 AI → 外包监工」5 个按钮。每个按钮都从真实 RPC 入口测，不靠“看起来能点”。
> 原 17 面板 / 48 按钮的用例继续以 `按钮测试用例-vision.7.md` 为准；本文件只补本轮新增部分。

## 1. 交给豆包做

- 入口：网页 AI 面板 → 外包监工 → 任务输入框 → 「交给豆包做」。
- 前端命令：`delegation_delegate`，参数 `task`、`dir`（工作区）。
- 后端行为：分类 → 若 `delegate`，豆包新开对话、发 brief、等代码块、落盘、6 项审查。
- 成功：返回 `delegation_result`，含 `mode=delegate`、`files`、`checks`、`passed`。
- 失败：豆包无代码块 → `checks.artifacts=false`、`passed=false`，不落盘冒充、不提交。
- 测试：`tests/delegation-panel.test.tsx` 验证点击发出 `{cmd:"delegation_delegate", task, dir}`；真实 CLI 样本见 `证据/delegation-live-v8.json`。

## 2. 审查产物

- 入口：外包监工 → 「审查产物」。
- 前端命令：`delegation_review`，参数 `dir`。
- 后端行为：只读指定目录，跑 HTML/CSS/JS/后端/README/外链 6 项；不改文件、不调模型。
- 成功：`review.passed=true`，逐项 `checks` 有 detail。
- 失败：任一项 false；「提交验收」保持禁用。
- 测试：`tests/delegation-panel.test.tsx` + `tests/delegation-review.test.ts`（真实启动 Node 后端起随机端口，`/health` 200）。

## 3. 退回重做

- 入口：外包监工 → 「退回重做」。
- 前端命令：`delegation_delegate`，参数 `task`、`feedback`（取 `review.failures` 或上次 `reason`）、`dir`。
- 后端行为：带失败项再发一次；最多人工点一次，不自动无限重试。
- 成功：第二次返回新目录（同名加 `-2`），旧产物保留。
- 失败：第二次仍 `passed=false`，UI 明确显示失败项，不静默成功。
- 测试：`tests/delegation-panel.test.tsx` 验证 feedback 原样发出；本轮没有真实 FAIL 第二次样本，验收时不得写成“已实测通过”。

## 4. 提交验收

- 入口：外包监工 → 「提交验收」。
- 前端命令：`delegation_commit`，参数 `dir`。
- 后端行为：再跑一次审查；`passed` 才 `git add -- <dir>` 并 `git commit`；只提交该目录。
- 成功：返回 `delegation_commit`，含 `ok=true`、`commit` 短号。
- 失败：审查未过/无改动/非仓库目录 → `ok=false`、`reason`，不产生提交。
- 测试：`tests/delegation-panel.test.tsx` 验证未过时按钮禁用；提交门逻辑在 `src/delegation/commit.ts`。

## 5. 查看产物

- 入口：外包监工 → 「查看产物」。
- 前端行为：展开当前 `delegation.files` 列表；不发 RPC、不读文件内容。
- 成功：显示 `index.html`、`styles.css`、`server.js`、`README.md` 等。
- 失败：无 `dir` 时按钮禁用。
- 测试：`tests/delegation-panel.test.tsx` 点击后断言文件列表出现。

## 6. 状态与禁用规则

| 状态 | 表现 |
|---|---|
| 空闲 | 只有输入任务后「交给豆包做」可点 |
| 发送中 | 按钮进入 pending，防重复发单 |
| 等待人工验证 | 沿用网页 AI 的验证码区，任务暂停 |
| 审查中 | 「审查产物」pending |
| 通过 | 「提交验收」可点；显示 6 项 ✓ |
| 失败 | 「提交验收」禁用；显示失败项；可点「退回重做」 |

## 7. 验收命令

```bash
npx vitest run tests/delegation-panel.test.tsx
npx vitest run tests/delegation-review.test.ts
bash scripts/smoke-vision8.sh
python3 scripts/webai-blackbox.py
```
