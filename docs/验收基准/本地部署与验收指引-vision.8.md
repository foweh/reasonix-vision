# Reasonix 0.53.1-vision.8 本地部署与验收指引

> 给本地负责部署的人看这一份就够了：下载、安装、启动、验收命令、找文件/找代码规则、已知未完成项都在这里。
> 版本：`0.53.1-vision.8`，底座 `desktop-v0.53.0`；不使用 2.x 前端；金额只用人民币。

## 1. 先看结论

- 已在干净 clone 上按本文命令做完整安装、构建、冒烟验证：`npm ci` + dashboard/desktop 依赖 + `npm run build` + `smoke-vision8.sh` 全过，版本 `0.53.1-vision.8`。
- 工程门已经用工具跑过：版本、构建、双端类型检查、lint、46 项定向测试、两套黑盒、sidecar 0 token RPC 全过；最后一行 `SMOKE PASS (0.53.1-vision.8)`。
- 全量白盒已经跑过：3874 项通过、9 项跳过、309 个测试文件全过；Java 3 个超时已定位为 `ClassSourceFinder` 显式传空仓库路径时仍去扫 `~/.m2`/`~/.gradle` 的真实 bug，修完后 `tests/java-source.test.ts` 42/42 通过。
- 功能验收**没有全部通过**：豆包云电脑真实产物、手机号登录自动化、额度判断/转交/0.53 接管、Kimi/DeepSeek 单页分流、真实人机验证仍缺证据。验收时按第 8 节逐条看，不要把工程门通过当成全部完成。

## 2. 下载

公开地址：

```bash
git clone https://github.com/foweh/reasonix-vision.git
cd reasonix-vision
git log -1 --oneline
```

如果提示 404，说明仓库是私有的：让部署的人用有权限的 GitHub 账号登录后再 clone，或由仓库所有者给一个临时只读权限；不要把访问 token 写进命令行、脚本或聊天记录。

建议固定到验收提交，不要跟 `main` 漂移：

```bash
git fetch origin
git checkout main
git pull --ff-only
```

## 3. Linux 安装

前置：Node.js 22 或更高、npm、Chromium/Chrome。

```bash
node -v            # 必须是 v22.x 或更高
npm -v

# 国内镜像，避免拉包慢
npm config set registry https://registry.npmmirror.com

npm ci
npm --prefix dashboard ci
npm --prefix desktop ci

npm run build
node dist/cli/index.js --version
```

预期输出版本：`0.53.1-vision.8`。

> 本文已在 `/tmp` 干净 clone 上实际执行过，不是只写命令。

如果 `npm ci` 因 lockfile 或网络失败，退回：

```bash
npm install --no-audit --no-fund
```

## 4. Windows 安装

前置：Node.js 22+、Git、Chrome。

```powershell
git clone https://github.com/foweh/reasonix-vision.git
cd reasonix-vision

npm config set registry https://registry.npmmirror.com
npm ci
npm --prefix dashboard ci
npm --prefix desktop ci
npm run build
node dist\cli\index.js --version
```

预期：`0.53.1-vision.8`。

Windows 上找文件/找代码的同理工具：

| Linux 工具 | Windows 对应 | 用途 |
|---|---|---|
| `plocate` / `everything` | Everything（安装后建索引） | 按文件名秒搜全盘 |
| `rg` | `rg`（ripgrep） | 按文件内容搜索，最快 |
| `fd` | `fd`，或 `where.exe`、PowerShell `Get-ChildItem -Recurse` | 按文件名/后缀找 |
| `nav-keeper` | `nav-keeper` 的 `install.ps1` | 每个目录生成 `NAV.md`，按目录跳文件 |
| `code_nav` / LSP | VS Code `Ctrl+Shift+F`、`F12`、`Shift+F12` | 全文搜索、跳定义、找引用 |

`nav-keeper` 安装：

```powershell
cd nav-keeper
powershell -ExecutionPolicy Bypass -File install.ps1
navkeeper scan  C:\path\to\reasonix-vision
navkeeper build C:\path\to\reasonix-vision
navkeeper verify C:\path\to\reasonix-vision
```

## 5. 启动 Chrome 调试端口

网页 AI 适配依赖 CDP，必须先开 9222。用独立 profile，避免和日常 Chrome 抢登录态。

Linux：

```bash
google-chrome \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.reasonix-chrome"
```

Windows PowerShell：

```powershell
& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" `
  --remote-debugging-port=9222 `
  --user-data-dir="$env:LOCALAPPDATA\reasonix-chrome"
```

验证：

```bash
curl http://127.0.0.1:9222/json/version
```

## 6. 启动

### 6.1 启动带 dashboard 的 code 会话

```bash
node dist/cli/index.js code . --open-dashboard
```

首次启动会要求 DeepSeek API key；按提示填，key 会保存在本机 `~/.reasonix/config.json`，不要提交到仓库。启动后 dashboard 会在浏览器打开，侧栏有「网页 AI」「GLM 助手」「功能中心」。

固定端口（方便本机验收）：

```bash
node dist/cli/index.js code . --dashboard-port 7788 --open-dashboard
```

### 6.2 只跑命令行验收

```bash
node dist/cli/index.js --version
node dist/cli/index.js doctor
```

## 7. 验收命令（复制即用）

在仓库根目录执行：

```bash
# 1) 版本
node dist/cli/index.js --version

# 2) 冒烟：构建 + 双端 tsc + lint + 13 个测试文件 + sidecar + 两套黑盒
bash scripts/smoke-vision8.sh

# 3) 功能中心黑盒：16 按钮 / 15 面板
python3 scripts/panel-blackbox.py

# 4) 网页 AI / 外包监工黑盒：10 按钮
python3 scripts/webai-blackbox.py

# 5) 外包监工定向白盒
npx vitest run \
  tests/delegation-classify.test.ts \
  tests/delegation-artifacts.test.ts \
  tests/delegation-review.test.ts \
  tests/delegation-service.test.ts \
  tests/delegation-panel.test.tsx \
  tests/delegation-commit.test.ts

# 6) Java 查找回归
npx vitest run tests/java-source.test.ts

# 7) 代码导航工具
npx tsx scripts/e2e-code-query.mts
```

预期：第 2 条最后一行 `SMOKE PASS (0.53.1-vision.8)`；第 3 条 `ALL PASS: 16 buttons, 15 panels`；第 4 条 `ALL PASS: 10 webai/GLM buttons`。

## 8. 验收时逐条看：已通过 / 未通过

> 本轮工具实测原始记录见 [`证据/验收工具实测-2026-11-28.md`](./证据/验收工具实测-2026-11-28.md)。

### 8.1 已用工具验证

- [x] 版本 `0.53.1-vision.8`。
- [x] `bash scripts/smoke-vision8.sh` 全过；13 个测试文件 46/46；功能中心 16/16；网页 AI 10/10。
- [x] sidecar 0 token RPC：`webai_status`、`glm_get`、`webai_bridge_start` 均返回，桥接地址 `http://127.0.0.1:9417/v1`。
- [x] 网页 AI 登录态：豆包、Kimi、千问、DeepSeek、元宝 `logged_in`；GLM `logged_out`，按用户要求跳过。
- [x] 代码导航 `get_symbols` / `find_in_code` 在 TS、Python、Go、Rust、Java 样例上返回符号和行号。
- [x] `ClassSourceFinder` 空仓库路径回归：42/42 通过；不再误扫 `~/.m2`/`~/.gradle`。

### 8.2 找文件实测：不是所有搜索都省 token

同一仓库，`tiktoken o200k_base` 只算会进上下文的输出：

| 做法 | 输出量 | 结论 |
|---|---:|---|
| `rg -n -m1 --no-heading "DelegationService" src` | 64 token | 已知精确标识符，最便宜 |
| `smart_search.py "DelegationService" --path src --ext ts --top 5` | 93 token | 多条件方便，但元数据比裸 `rg` 贵 |
| `rg -n "额度\|上限\|预算\|拒单" src` | 1,195 token / 25 行 | 宽词噪声大 |
| 整读 `src/loop.ts` | 10,088 token / 1,138 行 | 最贵，禁止 |
| 中文概念直接搜 `额度 上限...` | 13 token，`NO_HIT` | 源码是英文命名，中文概念先翻成 `cap`/`budget`/`quota` |

结论：**找文件本身不自动省 token；选错工具会比整读还贵。**
规则固定为：

1. 已知精确标识符、报错原文：`rg -n -m1`，不要先上模糊搜索。
2. 中文概念：先翻成英文标识符，再搜；搜不到写 `NO_HIT keyword=... path=...`，不凭印象说“没有”。
3. 关键词 + 时间 + 路径 + 后缀：`smart_search.py --path --since --ext --top 5`；`--top` 不超过 5。
4. 只知道“最近改的”：`find . -type f -newermt '-1 day'`，不要用 `rg --sortr=modified`（实测乱序）。
5. 大文件只读命中行或行段，禁止整文件读；说“不存在”必须附查询语句。

### 8.3 写代码必须遵守的规则

来源：`REASONIX.md`、`src/code/prompt.ts`、`ai-dev-protocol/AGENTS.md`、`ai-dev-protocol/02-代码标准/编码与注释.md`。

- 先读真实源码/接口，再写；工具参数以源码 schema 为准，不猜。
- 多文件重构/架构变更先 `submit_plan` 并停下等批准；3+ 步用 `todo_write`，同一时间只一个 `in_progress`。
- 改文件前必须先 `read_file`；`edit_file` 的 SEARCH 必须逐字节匹配；不要用 `write_file` 偷改已有文件。
- `dist/`、`.reasonix/semantic/` 是生成物，禁止手改；改 `src/loop.ts`、`src/repair/`、`src/tools/`、`src/mcp/` 必须跑测试。
- TypeScript：`strict`、`noUncheckedIndexedAccess`、`noImplicitOverride`；类型导入用 `import type`；具名导出，不用 default。
- 注释写“做什么 + 为什么 + 前置/副作用/返回”，不写“定义变量/循环”这种废话；不留 `console.log`、注释掉的旧代码。
- 提交信息 `<类型>: <一句话>`，一个提交只干一件事。
- 没有规划 md 不开工；没有按规划验收不发布；覆盖/删除/force push 前先 commit 或备份。

### 8.4 功能项：仍未通过，不要勾

- [ ] 豆包云电脑真实代码任务：代码已改成 `mode=cloud`、`intent=task`、`fresh=true`，但本轮没有新的真实云电脑 4 文件产物；旧的生日网站证据是对话模式，不能冒充云电脑。
- [ ] 手机号登录自动化：Kimi/DeepSeek/千问本轮是浏览器手工/半自动登录；`webai_login` 代码仍以扫码为主，没有手机号输入自动化。
- [ ] 额度状态机：`running` / `quota_exhausted` / `no_response` 没有完整实现；当前只在可见 toast 命中“额度不足/限流”时抛错，不能区分“还在跑”和“额度用完”。
- [ ] 额度用完转交链：没有“豆包额度用完 → Kimi/DeepSeek → 0.53 接管”的自动执行与 UI 提示。
- [ ] 0.53 接管：没有 `delegations/<slug>-self`、fallback token 记账、最多两轮修复。
- [ ] 小型单页分流：Kimi/DeepSeek/Qwen 单 HTML 的 5 项审查契约未实现；当前外包只走豆包 6 项全栈审查。
- [ ] 真实人机验证：DeepSeek 本轮真实出现过“点最小黄色圆柱体”，用户接管后通过；但应用没有把这次 handoff 固化成可重复的 `needs_human` 状态机证据。
- [ ] 元宝：已登录，但本轮没有单独确认新消息/单页回归。
- [ ] 失败退回第二次真实样本：只有按钮和逻辑，没有真实 FAIL 后重跑样本。
- [ ] Tauri 旧壳：`desktop/src` 没加网页 AI/GLM 面板；本轮前端交付是 0.53 的 `dashboard`。
- [ ] GLM：按用户要求直接跳过；适配代码保留，但不再登录、不再测试、不参与分流和兜底。

## 9. 本机排错

| 症状 | 先查 |
|---|---|
| dashboard 打不开 | 是否用了 `--no-dashboard`；看启动日志里的 `127.0.0.1:<port>?token=...` |
| 网页 AI 全部 `browser=offline` | Chrome 是否带 `--remote-debugging-port=9222` 启动；`curl 127.0.0.1:9222/json/version` |
| 站点显示未登录 | 浏览器里手动登录；验证码/扫码由本人完成，AI 不代答 |
| `找不到云电脑入口` | 豆包页面是否改版；看 `src/webai/sites.ts` 的 `cloud` 选择器；不要静默改对话 |
| 豆包显示额度不足 | 这是失败态，不重发、不换号刷额度；按验收文档走转交链（当前链未实现，先人工接管） |
| `npm ci` 失败 | 切国内镜像 `https://registry.npmmirror.com`；Node 是否 >=22 |
| `desktop` 测试报 `react-markdown` 找不到 | 先 `npm --prefix desktop ci` |
| 全量测试 Java 用例超时 | 已修 `ClassSourceFinder` 空仓库路径；确认拉的是最新提交 |

## 10. 安全与交付

- 不把 `~/.config/foweh_gh_token`、DeepSeek/GLM key、Cookie、二维码截图提交到仓库。
- 不默认打 zip；超过 30MB 的产物给下载直链。
- 不可撤回操作前先 commit 或备份。
- 验收以本文件和 `reasonix-0.53-豆包派活路由与验收-v2.md` 为准；工程门通过不等于功能全部通过。
