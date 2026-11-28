# GLM 全盘文件地图与工程规范 v1

> 版本：规划 v1.0 ｜ 日期：2026-11-28 ｜ 作者：热合曼 + Reasonix
> 基线：`desktop-v0.53.0` / `0.53.1-vision.8` ｜ 版本：`0.53.1-vision.9`（文件地图 P1 内测，非完整发布）
> 需求原话：`docs/需求/2026-11-28-GLM文件地图-原话.md`
> 验收清单：`docs/验收基准/GLM文件地图-验收清单-v1.md`
> 状态双图：`docs/state/事件图.md`、`docs/state/文件地图.md`

## 0. 一句话

给 Reasonix 装一张**本机文件地图**：GLM 在后台把“文件在哪、大概干什么”写成一句话索引，Reasonix 先查地图、再决定读哪个文件；地图用 hash 增量更新，不把整张地图塞进主模型上下文，用工具省 token。

## 1. 要解决的真实问题

现在的 Reasonix 找文件主要靠三种动作：

1. 全仓 `grep` / `search_content`：已知标识符很快，但中文概念、宽词会产生大量候选。
2. `read_file`：读错文件一次就是几千到一万 token；`src/loop.ts` 整读实测约 10,088 token。
3. 目录树 / `glm_file_map`：现有实现只扫当前工作区、最多 600 个文件、只把 220 个样本交给 GLM，按根目录 mtime 缓存；不是全盘索引，也没有 hash 增量、没有查询接口、没有后台调度。

用户要的不是“再做一个全仓 grep”，而是：

- **全盘**（至少用户指定根目录）知道文件在哪、大概干什么；
- 老文件先建图，新文件可以直接搜；
- 地图存在本机，Reasonix 按需读取，不默认进上下文；
- 文件改了只更新那一条，不重复烧 GLM 调用；
- CPU 空闲时自己跑，不打扰正常使用；
- 搜代码用成熟工具，不让模型瞎找。

## 2. 用户要求逐条落地（R1–R13）

| ID | 落地设计 | 验收方式 |
|---|---|---|
| R1 | `WorldMap` 扫描器 + GLM 摘要器；默认根目录可配置，输出 `~/.reasonix/file-map/` | `reasonix map scan` / `update` 报告；地图条目抽样 |
| R2 | `reasonix-mapd` 用户级后台进程；systemd user timer 或 cron `@reboot` | `systemctl --user status` + 运行日志 |
| R3 | `Nice=19`、`IOSchedulingClass=idle`、CPU 负载门限、随机抖动 | 负载日志；压测时暂停 |
| R4 | 内容 hash（大文件采样 hash）+ `mtime`/`size` 快速预判；只对新增/变更文件调 GLM | 改 1 个文件 → 只新增 1 条摘要；未变 → 0 调用 |
| R5 | 队列优先级：老文件、文档、源码优先；新文件可被 `rg` 直接搜 | 队列报告；新文件不阻塞查询 |
| R6 | 地图 JSONL 本机存储；`file_map` 工具只返回 top-N 摘要；不默认注入 prompt | 工具输出 ≤5 条、≤300 token；无整图注入 |
| R7 | 工具矩阵：精确词 `rg`/`navkeeper locate`，概念词 `navkeeper snip`/`file_map`，结构 `code-map-ai` | token 实测表；禁止全仓读 |
| R8 | 多语言：`rg` 全语言；`navkeeper` 29 种扩展名；`code-map-ai` 13 种语言；`ast-grep` 结构搜索可选 | 多语言用例 W/B 清单 |
| R9 | 代码规范：TypeScript strict、函数 ≤40 行、无 console、原子写、文档目录标准 | lint/typecheck/测试；抽查 3 个文件 |
| R10 | 需求原话、规划、验收清单、变更记录四件套 | 本文件 + 原话文件 + 验收清单 |
| R11 | 资源矩阵：GLM 地图、豆包云电脑、Quark 备份、GitHub 仓库、网页 AI 单页分流 | 资源盘点 + 真实登录/产物 |
| R12 | 白盒 + 黑盒 + 用例表；未测项留空 | 测试日志 + 验收清单 |
| R13 | 版本号 `0.53.1-vision.9`；未完成项不冒充 | `--version` + README/验收状态 |

## 3. 资源盘点（2026-11-28 实测）

### 3.1 GLM 免费 API

| 项 | 结果 |
|---|---|
| Key 位置 | `~/.config/glm/key`（600，49B）；与会话记录中的 key 指纹一致；**文档不写明文** |
| 端点 | `https://open.bigmodel.cn/api/paas/v4`（OpenAI 兼容） |
| `glm-4-flash` | HTTP 200，约 0.8s，返回 `OK`；**地图默认模型** |
| `glm-4.5-flash` | HTTP 200，约 1.6s；但 reasoning 会吃 token，`max_tokens` 太小时正文为空 |
| `glm-4.7-flash` | 本次实测 HTTP 429 / 1305（模型访问量过大），不能当稳定默认 |
| 现有代码问题 | `GlmClient` 只读 `~/.reasonix/glm.json` 或 `GLM_API_KEY`，不读 `~/.config/glm/key`；需要加只读回退 |
| 现有默认模型 | `glm-4.5-flash`；地图任务应改为 `glm-4-flash`，更稳、更省 |
| 限流 | 429 要按错误码区分：1302/1305 退避重试；1113 余额/套餐问题不重试；1308–1321 等重置 |
| 账本 | 继续用 `~/.reasonix/glm-ledger.json`；与主模型 12 万/日账本分开 |

### 3.2 全盘索引与代码搜索工具

| 工具 | 现状 | 适合 | 不适合 |
|---|---|---|---|
| `nav-keeper` | 本机已装 v1.1（7 命令）；仓库最新 v1.7.0（`snip`/`hunt`/`describe`/`locate`/`secrets`/`events`），临时目录实测可用 | 目录 NAV、符号定位、中文任务 BM25、非代码描述、每天 200–300 次限量 | 会在每个目录写 `NAV.md`，全盘直接跑会污染目录；需升级/包一层 |
| `code-map-ai` | 仓库可运行；Reasonix 仓库实测 1,052 文件、4,568 符号、4,527 边、4.25s、1.82M→100k token（18.2×） | 代码结构树、调用/继承关系 | `map.yaml` 本次输出**不带文件路径**，不能单独定位；必须配 `navkeeper locate`/`rg` |
| `rg` | 已装 | 精确标识符、报错原文、已知中文串 | 宽词、概念词会产生大量候选 |
| `fd` / `plocate` | 未装 | 文件名/后缀、全盘文件名秒查 | 内容搜索 |
| `ast-grep` | 未装 | tree-sitter 结构搜索/重写，多语言 | 纯文本、文件名 |
| `universal-ctags` | 未装 | 符号索引，zoekt 排序信号 | 不是完整调用图 |
| `zoekt` | 未装 | 多仓库、超大代码库 trigram 索引 | 单机小项目过重；索引占源码 10–30% |
| Everything（Windows） | 用户 Windows 侧可用 | 全盘文件名秒查 | 内容/符号 |
| VS Code | 已有 | `Ctrl+Shift+F` 全文、`F12` 定义 | 不适合当自动索引 |

**实测 token 对比（同一仓库）**

| 动作 | 输出体积 | 结论 |
|---|---|---|
| `rg -n -m2 "GlmPanel" dashboard/src src` | 419 B（约 100 token） | 已知符号首选 |
| `rg -n -m2 "button" dashboard/src src` | 3,845 B（约 950 token） | 宽词明显更贵，还未必命中 |
| `navkeeper locate ... GlmPanel` | 1 行 `dashboard/src/ui/glm-panel.tsx:5`，0 模型调用 | 符号定位首选 |
| `navkeeper snip ... "修改面板里的按钮点击行为"` | 4.2s、1 次 GLM、目标排第 2 | 中文概念可用，但会掺测试噪声；要再加精确词 |
| `code-map-ai` 全仓库 | 100,087 token 估算 | 只能查片段，绝不能整图进上下文 |
| 整读 `src/loop.ts` | 10,088 token（历史实测） | 地图/搜索命中后再读，避免整读 |

### 3.3 其他资源

| 资源 | 实测/状态 | 用途 | 约束 |
|---|---|---|---|
| GitHub | `~/.config/foweh_gh_token` 存在；个人远端 `foweh/reasonix-vision` 可推送 | 代码/文档/验收证据 | token 不进仓库、不打印 |
| 夸克网盘 | CLI 登录态有效；SVIP；容量 6.598 TB，已用约 4.341 TB，剩余约 2.257 TB | 备份、产物分发、大文件交换 | 不当唯一备份；上传前排除 `.env`/token/log |
| 云服务器 | 当前沙箱 2 vCPU / 3.9 GB；用户另有 32 核 / 125 GB 服务器 | 24h 索引、构建、测试 | 全盘索引不在 2C4G 沙箱跑 |
| 豆包云电脑 | 免费额度；能跑长任务；默认派活模式必须是“云电脑” | 下载/上传 HF、GitHub 国外资源；长时低难任务 | 需用户开机授权；产物必须落盘；额度用完要识别 |
| 网页版 AI | Kimi/DeepSeek/千问/元宝等；手机号登录；人机验证需用户接管 | 单页小任务、查资料、方案比对 | 不替代 Reasonix 审查；GLM 网页版不接入 |
| GLM 网页版 | 用户明确“最傻、跳过” | 不参与路由 | 不再尝试 |

## 4. 总体架构

```
┌─────────────────────────────────────────────────────────────┐
│ Reasonix 主模型（0.53.1-vision.9）                            │
│   ├─ file_map 工具：查地图，返回 top-N 路径+一句话+行号        │
│   ├─ search_content / rg：已知标识符精确搜                    │
│   ├─ navkeeper locate：符号 → 文件:行号（0 调用）             │
│   └─ code-map-ai：结构树/调用边（按需查片段）                  │
└───────────────┬─────────────────────────────────────────────┘
                │ 只读查询，0 模型调用
┌───────────────▼─────────────────────────────────────────────┐
│ WorldMap 服务（本机 ~/.reasonix/file-map/）                   │
│   entries.jsonl：路径/类型/大小/mtime/hash/摘要/角色/符号      │
│   manifest.json：根目录、版本、上次扫描、排除规则              │
│   queue.jsonl：待摘要队列（优先级）                            │
│   state.json：预算、计数、退避、最后运行                       │
│   lock：单实例锁                                              │
└───────────────┬─────────────────────────────────────────────┘
                │ 后台、低优先级、限流
┌───────────────▼─────────────────────────────────────────────┐
│ GLM 摘要器（glm-4-flash，免费）                               │
│   只看文件头/目录/文档标题/代码符号，写 1 句话职责             │
│   200–300 次/天，随机间隔，429 退避，断点续跑                  │
└─────────────────────────────────────────────────────────────┘
```

### 4.1 三层地图

| 层 | 位置 | 内容 | 是否进 Git |
|---|---|---|---|
| 全盘地图 `world` | `~/.reasonix/file-map/` | 所有已配置根目录的文件/目录条目、摘要、hash | 否（隐私） |
| 项目地图 `project` | 仓库 `docs/state/文件地图.md` | 只含该项目目录树、核心文件、关键函数行号 | 是（人工可读摘要） |
| 代码结构图 `code` | `~/.reasonix/file-map/code/<repo-hash>/` | `code-map-ai` 的 `map.yaml`/`edges.jsonl`/`stats.json` | 否（体积大） |

项目地图是“导出视图”，不是全盘地图的副本；它只写适合人看/下一个 AI 看的摘要，不写本机绝对路径和隐私。

### 4.2 存储位置与格式

选 `~/.reasonix/file-map/`，理由：

- 本机私有、不进 Git、不污染项目目录；
- 与 `~/.reasonix/glm-cache`、`glm-ledger.json` 同域，权限统一 600；
- 备份/清理只动一个目录；
- 不选 SQLite：当前依赖里没有 `better-sqlite3`，不想为一个索引加原生依赖；JSONL 可流式、可 `rg`、可断点续跑；
- 不选“每个目录写 NAV.md”：全盘会污染用户目录，且 `NAV.md` 会被项目 Git 跟踪；`nav-keeper` 只作为外部定位工具，不作为全盘地图存储。

目录结构：

```
~/.reasonix/file-map/            # 0700
├── manifest.json                # 根目录、排除规则、版本、上次扫描
├── entries.jsonl                # 一行一个文件/目录条目（含摘要）
├── queue.jsonl                  # 待摘要队列（按优先级）
├── state.json                   # 今日调用数、429、最后运行、锁信息
├── errors.log                   # 失败与跳过原因（脱敏）
└── code/<repo-hash>/            # 可选的 code-map-ai 输出
```

`entries.jsonl` 示例（路径已脱敏）：

```json
{"v":1,"root":"/home/user","path":"/home/user/project/src/ui/glm-panel.tsx","rel":"project/src/ui/glm-panel.tsx","kind":"file","ext":".tsx","size":1834,"mtimeMs":1790000000000,"hash":"sha256:ab12…","hashKind":"full","role":"source","lang":"tsx","summary":"GLM 助手面板：配置 key、找文档、生成文件地图。","symbols":["GlmPanel"],"status":"ok","model":"glm-4-flash","updatedAt":"2026-11-28T12:00:00+08:00"}
```

字段约定：

- `path` 绝对路径只在本机；`rel` 相对根目录；导出项目地图时只写 `rel`。
- `hashKind`：`full`（≤1 MiB 全文件 SHA-256）或 `sampled`（大文件 = size + 首 64 KiB + 尾 64 KiB 的 SHA-256）。采样式不是密码学证明，只用于“变没变”的增量判断。
- `role`：`source|doc|config|data|media|binary|secret|generated|other`。
- `status`：`ok|pending|skipped|failed|stale`。
- 目录条目 `kind:"dir"`，摘要写“这层放什么”，不写绝对路径。
- 任何摘要不得含密钥、cookie、token 明文；发现即打码并标 `secret`。

### 4.3 扫描算法

1. 读 `manifest.json` 的根目录；默认建议 `~`，但首次运行必须让用户确认范围（全盘/仅工作区/指定目录）。
2. `readdir` 递归，`withFileTypes`；默认不跟随符号链接，避免环。
3. 排除目录（可配置）：
   - VCS/构建/依赖：`.git`、`node_modules`、`dist`、`build`、`coverage`、`.next`、`target`、`vendor`、`__pycache__`、`.venv`、`venv`、`site-packages`；
   - 缓存/浏览器：`.cache`、`Cache`、`Code Cache`、`GPUCache`、`browser`、`Crashpad`；
   - 本工具自身：`~/.reasonix/file-map`、`~/.reasonix/glm-cache`；
   - 隐私/凭据：`.ssh`、`.gnupg`、`.config` 下的密钥文件、`*.pem`、`*.p12`、`id_rsa*`、`.env*`、`*token*`、`*credential*`、`cookies*`、`Login Data`、`*.key`（只记录元数据，不读内容，不交 GLM）。
4. 对每个文件先 `stat`：
   - 若 `(size, mtimeMs)` 与旧条目一致 → 直接复用旧 hash/摘要，不读内容；
   - 若不一致 → 计算 hash；若 hash 仍一致（只改了 mtime）→ 复用摘要；
   - 若 hash 变了 → 标 `pending`，进队列。
5. 删除/改名：本轮没扫到的旧路径标 `stale`；连续 2 轮不在才删除；改名按 hash 匹配可复用摘要。
6. 目录 mtime 只作为遍历线索，不作为“内容没变”的证据；文件级 hash 才是准绳。
7. 首次扫描只做元数据 + 本地启发式（扩展名、目录名、代码符号），不立即把几万文件全发给 GLM；先出“可查询的骨架地图”。

### 4.4 GLM 摘要算法

- 模型：`glm-4-flash`（免费、稳定、0.8s 级）；`glm-4.5-flash` 只作备用，且给足 `max_tokens`。
- 输入：不整文件。代码取前 40 行 + 符号/注释；文档取标题/前 1,200 字/目录；二进制只给文件名/类型/大小；图片第一版只记元数据，不做视觉理解。
- 输出：严格 JSON：
  ```json
  {"summary":"一句话职责","role":"source|doc|config|data|media|binary|other","symbols":["..."]}
  ```
- 校验：`summary` 必须 ≤80 字；不得出现路径中不存在的文件名；`role` 必须在枚举内；不合规重试 1 次，仍失败则本地模板兜底。
- 批量：默认 5 个文件/请求，单请求输入 ≤6,000 字；`temperature:0.1`；`max_tokens:400`。
- 预算：200–300 次/天（当天首次随机定上限）；与 `glm-ledger` 共用但独立计数；超过预算停止，第二天续跑。
- 退避：429/1305 → 1.5s、3s、6s、12s；1302 → 5s、15s、30s；1113/1308–1321 不盲目重试，记录原因等重置。
- 断点：每完成一个批次，原子写 `entries.jsonl` + `queue.jsonl`；进程被杀不重做已完成条目。
- 失败降级：GLM 不可用 → 用本地模板（目录名 + 扩展名 + 首行注释/标题）先填，标 `model:"local"`；后续 GLM 可用再升级，不阻塞地图查询。

### 4.5 调度：CPU 空闲时自己跑

首选 systemd user timer（Linux）：

```ini
# ~/.config/systemd/user/reasonix-mapd.service
[Service]
Type=oneshot
ExecStart=%h/.local/bin/reasonix map update --max-glm 250 --idle
Nice=19
IOSchedulingClass=idle
```

```ini
# ~/.config/systemd/user/reasonix-mapd.timer
[Timer]
OnBootSec=10min
OnUnitActiveSec=30min
RandomizedDelaySec=15min
Persistent=true
```

流程：

1. 每 30 分钟检查一次；随机延迟 0–15 分钟，避免固定时刻打限流。
2. 读 `/proc/loadavg`；`load1 / cpuCount > 0.30` 连续 5 分钟 → 本轮跳过（记日志，不算失败）。
3. 若在电池供电（`/sys/class/power_supply/BAT*` 存在且 `status=Discharging`），只做元数据扫描，不调 GLM。
4. 单次最多 250 次 GLM；单次最长 20 分钟；到点退出，下次续跑。
5. 失败不弹窗；写 `errors.log`；连续 3 次失败才在 dashboard 状态里提示。
6. 没有 systemd 的环境用 cron：`@reboot sleep 600; reasonix map daemon`；Windows 用任务计划程序 + PowerShell 包装。

### 4.6 查询：Reasonix 怎样“看地图”

新增本地工具 `file_map`（只读）：

```json
{"query":"GLM 面板在哪","root":"/home/user/project","limit":5}
```

返回：

```text
query: GLM 面板在哪
1. dashboard/src/ui/glm-panel.tsx:5  [source]  GLM 助手面板：配置 key、找文档、生成文件地图。
2. dashboard/src/App.tsx:59          [source]  注册/挂载 GLM 面板。
...
```

规则：

- 只返回 top-N（默认 5，最多 8）；每条 ≤80 字摘要 + 路径 + 可选行号；总输出 ≤300 token。
- 不返回整张地图、不返回文件正文、不返回绝对路径（项目内用 `rel`）。
- 查不到时返回“未命中 + 建议”：精确标识符 → `search_content`；文件名 → `search_files`/`glob`；结构 → `navkeeper locate`。
- `file_map` 的检索是本地 BM25/子串 + 符号匹配，0 模型调用；不调用 GLM。
- 地图条目不存在时，工具不自动建图；提示 `reasonix map scan`，避免查询时偷偷烧 CPU。

### 4.7 Token 口径：怎样上 Reasonix 的 token

**原则：地图是“按需查的索引”，不是“每轮注入的上下文”。**

- 不把 `entries.jsonl`、`map.yaml` 放进 system prompt / 每轮 messages。
- `file_map` 每次只返回命中摘要；主模型看到的是 100–300 token，而不是 100k token 的全图。
- GLM 摘要发生在后台，走独立账本，不计入主模型 12 万/日；但它的输出只写地图，不回灌主上下文。
- 查询顺序：
  1. 已知精确标识符/报错原文 → `search_content`/`rg`（约 100 token）；
  2. 已知符号名 → `navkeeper locate`（0 调用，1 行）；
  3. 中文概念/“大概是干嘛” → `file_map`（0 模型调用，约 100–300 token）；
  4. 地图命中后再 `read_file` 只读命中段（用 `range`/`head`），不整读；
  5. 地图未命中 → 精确 `rg`；仍无 → 才扩大范围。
- 绝不允许：`cat entries.jsonl`、把 `map.yaml` 整份贴进 prompt、把 `glm_file_map` 的 raw JSON 直接回灌主模型。
- 度量：每次 `file_map` 记录返回字节数；验收对比“地图查询 vs 直接读文件”的 token；目标平均 ≤300 token/查询。

## 5. 找文件/找代码工具矩阵（必须按这个选）

| 你的问题 | 首选 | 备选 | 不要做 |
|---|---|---|---|
| 我知道函数名/类名/报错原文 | `search_content` / `rg -n -m1` | `navkeeper locate`（符号定义） | 不要先 `file_map` 或全仓读 |
| 我知道文件名/后缀 | `glob` / `search_files` / `fd` | Everything（Windows）、`plocate` | 不要 grep 内容 |
| 我只会说“改那个按钮” | 先翻成英文标识符（`button`、`onClick`）再 `rg`；中文概念用 `navkeeper snip`/`file_map` | `file_map` top-N | 不要直接 `rg "按钮"` 全仓 |
| 我想知道“这个目录大概是干嘛的” | `file_map` | 读该目录 `NAV.md`/`docs/state/文件地图.md` | 不要读整个目录 |
| 我想看代码结构/调用关系 | `code-map-ai` 的 `map.yaml` 片段 + `edges.jsonl` | `navkeeper locate` 补文件:行号 | 不要整图进上下文 |
| 我想按语法形状找（如所有 `unwrap()`） | `ast-grep` | `rg` 正则 | 不要靠模型读文件猜 |
| 多仓库/超大代码库全文 | `zoekt`（可选） | `rg` 分目录 | 不要为小项目上 zoekt |
| 中文页面文案/中文注释 | `rg` 中文串（`navkeeper` 支持 bigram） | `navkeeper snip` | 不要先翻译成英文再猜 |

**Windows 对应**：

- 全盘文件名：Everything（建立索引后秒查）；临时用 `where.exe /r` 或 PowerShell `Get-ChildItem -Recurse`。
- 内容：`rg`（ripgrep Windows 版）；VS Code `Ctrl+Shift+F`。
- 符号：VS Code `F12`/`Shift+F12`；`nav-keeper install.ps1` 的 `locate`。
- 结构：`code-map-ai` 在 Windows Python 环境跑；路径分隔符统一转 `/`。

## 6. 代码与文档规范（企业标准，四个月后仍可读）

### 6.1 目录规范

```
<repo>/
├── src/                     # 源码；按领域分目录，不按“类型”堆文件
├── dashboard/               # 0.53 dashboard（不重写）
├── tests/                   # 白盒测试；文件名 <module>.test.ts
├── scripts/                 # 可复现脚本（smoke、release、mapd）
├── docs/
│   ├── 需求/                # 用户原话、需求条目
│   ├── 规划/                # 规划、变更记录
│   ├── 设计/                # 架构、数据格式、决策记录
│   ├── 验收基准/            # 验收清单、证据、按钮用例
│   └── state/               # 事件图、文件地图（当前状态）
├── release/                 # 打包脚本 + 打包产物（按版本分目录）
├── README.md                # 覆盖式当前状态（顶部写“改了什么”）
└── CHANGELOG.md             # 版本变更
```

- 用户口述“doc 文件夹”，仓库现用 `docs/`；统一为 `docs/`，不另建 `doc/` 造成两套。
- 文档一律进 `docs/`，不散落根目录；根目录只留 README/CHANGELOG/LICENSE 等入口文件。
- 打包产物放 `release/<version>/`，打包脚本 `scripts/release.sh` 生成到该目录；不把 zip/tar 放源码根目录。
- 任何生成物（`dist/`、`build/`、`coverage/`）不进 Git；`dist/` 不手改。

### 6.2 代码规范

- TypeScript `strict`、`noUncheckedIndexedAccess`；不用 `any` 逃逸；具名导出；类型导入用 `import type`。
- 函数 ≤40 行，一个函数只做一件事；复杂分支拆纯函数，IO 与纯逻辑分离（扫描器/存储/查询可单测）。
- 不留 `console.log`/`print`/注释掉的旧代码；日志走统一 logger 或返回结构化结果。
- 魔数给常量名 + 来源注释；路径、预算、排除目录、模型名全部可配置。
- 注释写“做什么 + 为什么 + 前置/副作用/返回”，不写“定义变量”。
- 原子写：临时文件 + `rename`；`~/.reasonix/file-map` 0700，文件 0600；单实例 `lock`，避免两个 daemon 同时写。
- 新依赖必须论证：核心地图不引入 SQLite/原生库；`code-map-ai`/`navkeeper` 是外部可选工具，不硬绑定。
- 不改 0.53 后端；不删文件；版本号只在测试通过后 bump。

### 6.3 需求文档规范（四件套）

1. **原话**：`docs/需求/<日期>-<主题>-原话.md`，逐字复制用户消息；验收时直接打开。
2. **规划**：本文件；写目标、非目标、架构、资源、测试、验收、风险。
3. **交付对照**：交付时新增 `docs/验收基准/<主题>-交付对照.md`，逐条写“用户要求 / 实际实现 / 证据 / 通过?”。
4. **变更记录**：本文件 §10 或 `docs/规划/变更记录.md`；任何需求变更先经用户同意，再改文档，再改代码。

验收只看这四件套 + 测试日志，不看“我觉得差不多了”。

## 7. 测试计划（白盒 + 黑盒 + 用例）

### 7.1 白盒（核心逻辑，不依赖网络）

| ID | 场景 | 输入 | 期望 |
|---|---|---|---|
| W01 | 首次扫描 | 临时目录 3 文件 2 目录 | 条目数正确；目录/文件 role 正确 |
| W02 | 未变文件 | 再扫一次 | 0 个 pending；0 次 GLM |
| W03 | 改 1 个文件 | 改内容 | 只有该文件 pending；hash 变化 |
| W04 | 只改 mtime | `touch` | hash 不变 → 不重新摘要 |
| W05 | 删除文件 | 删除 | 标 stale；第二轮删除 |
| W06 | 改名 | 同名内容移动 | hash 匹配 → 复用摘要 |
| W07 | 大文件 | >1 MiB | `hashKind=sampled`；不整读 |
| W08 | 二进制 | png/zip | 只元数据；不交 GLM |
| W09 | 凭据 | `.env`/`id_rsa` | role=secret；不读内容；不交 GLM |
| W10 | 排除目录 | node_modules/.git | 不进入 entries |
| W11 | 符号链接环 | a→b→a | 不跟随/不崩溃 |
| W12 | GLM 429 | mock 1305 | 退避后成功；账本 rateLimited+1 |
| W13 | GLM 坏 JSON | 非 JSON | 重试 1 次；仍坏 → 本地模板 |
| W14 | 预算耗尽 | 当日 250 次 | 停止；不超预算；第二天续跑 |
| W15 | 查询排序 | 路径+摘要混合 | 精确符号 top-1；中文概念 top-3 含目标 |
| W16 | 原子写/并发 | 两个进程 | lock 生效；不写坏 JSONL |
| W17 | 空根目录/无权限 | 空目录、不可读 | 返回 0/跳过；不崩溃 |
| W18 | 路径规范化 | Windows `\` 与 `/` | 输出统一 `/`；不重复条目 |

### 7.2 黑盒（从用户入口进）

| ID | 场景 | 步骤 | 期望 |
|---|---|---|---|
| B01 | 初始化 | `reasonix map scan --root <tmp>` | 输出 files/dirs/skipped；地图文件存在 |
| B02 | 增量 | 改 1 文件后 `map update` | 输出 1 changed；GLM 调用 ≤1 批 |
| B03 | 查询 | `reasonix map find "GLM 面板在哪"` | 首条 `dashboard/src/ui/glm-panel.tsx`；≤300 token |
| B04 | 工具 | 在 Reasonix code 模式问“GLM 面板在哪” | 调用 `file_map` 或 `locate`，不整读仓库 |
| B05 | 精确词 | 问“GlmPanel 在哪” | `rg`/`locate` 命中；不调 GLM |
| B06 | 中文概念 | 问“改按钮的点击行为” | 返回候选；明确标注低置信/建议精确词 |
| B07 | 空闲调度 | 制造 CPU 负载后 `map update --idle` | 跳过并记日志；负载降后继续 |
| B08 | 预算 | `--max-glm 2` | 只处理 2 批；剩余 pending |
| B09 | 断点 | 处理中 kill；重启 | 已完成不重做；队列继续 |
| B10 | 隐私 | 扫描含 `.env` 的目录 | 不出现在 GLM 请求/摘要 |
| B11 | 导出 | `map export --project <repo>` | 生成 `docs/state/文件地图.md`，无绝对路径 |
| B12 | 24h | 真机跑 1 天 | 无崩溃；预算内；覆盖率报告；错误可读 |
| B13 | 版本 | `reasonix --version` | `0.53.1-vision.9` |
| B14 | 回归 | 全量 `vitest` + smoke | 0.53 后端零删除；全绿 |

### 7.3 真机/验收顺序

1. 先跑白盒（无网络、临时目录）。
2. 再跑黑盒 CLI（临时目录 + 真实小项目）。
3. 再在 Reasonix code 模式跑工具调用（真实问答）。
4. 最后 24h 真机调度（用户本机/32 核服务器）。
5. 未测项在验收清单里保留 `[ ]`，不写“通过”。

## 8. 预期效果与成功标准

### 8.1 预期（不是承诺）

- **首日**：配置根目录的元数据 100% 入地图；代码结构图一次生成；GLM 摘要 1,000–3,000 个高价值/老文件（受 200–300 次/天限制）。
- **7 天**：文本类文件（代码/文档/配置）约 80% 有一句话摘要；图片/二进制只记元数据。
- **查询**：`file_map` 平均 ≤300 token；精确 `rg` 约 100 token；比整读常见文件（5k–10k token）省 90% 以上。
- **CPU**：索引期间平均负载 <10%；负载高时暂停；不打扰正常使用。
- **可靠性**：24h 无崩溃；不重复调用；429 可恢复；断电/重启续跑。

### 8.2 成功标准（全部满足才算成功）

- [ ] A1 需求原话、规划、验收清单、变更记录已提交 GitHub。
- [ ] A2 `reasonix map scan/update/find/status/export` 可用；`file_map` 工具在 code 模式可用。
- [ ] A3 白盒 W01–W18 全过；黑盒 B01–B14 全过或明确标未测。
- [ ] A4 24h 真机运行：无崩溃、预算内、增量正确、覆盖率报告可读。
- [ ] A5 token 实测：地图查询 ≤300 token；不把整图/整文件塞进主上下文。
- [ ] A6 隐私：密钥/`.env`/`.ssh` 不进 GLM、不进地图摘要、不进 Git。
- [ ] A7 代码规范：`npm run lint`、`typecheck`、`vitest` 通过；函数/注释/目录抽查合格。
- [ ] A8 0.53 后端零删除；`git diff --diff-filter=D desktop-v0.53.0..HEAD` 为 0。
- [x] A9 版本号 `0.53.1-vision.9`；文档已写 P1 内测、未完成项不冒充。
- [ ] A10 夸克备份/GitHub 推送证据齐全；部署指引可复制执行。

**只要 A1–A10 有任一 `[ ]`，项目不算成功，不得写“完成”。**

## 9. 实施计划

| 阶段 | 内容 | 产出 | 预估 |
|---|---|---|---|
| P0 | 资源盘点 + 本规划 + 原话 + 验收清单 + 状态双图；提交 GitHub | 本文件等 | 本次 |
| P1 | `src/glm/file-map-store.ts`、`scanner.ts`、`query.ts` + 白盒 W01–W11/W15–W18 | 可扫描/可查询，不调 GLM | 0.5–1 天 |
| P2 | GLM 摘要器 + 预算 + 退避 + 断点（W12–W14） | 后台摘要可用 | 0.5–1 天 |
| P3 | `file_map` 工具 + CLI `reasonix map` + 导出项目地图 | Reasonix 可查询 | 0.5 天 |
| P4 | daemon/systemd/cron + 负载门限 + token 度量 | 24h 可跑 | 0.5 天 |
| P5 | 黑盒 B01–B14 + 真机 24h + 验收证据 + 版本号 | `0.53.1-vision.9` | 1–2 天 |

> P1 开始前先提交本规划；P1 不调 GLM，先把“扫描/增量/查询”做扎实，避免免费额度浪费在调试上。

### 9.1 当前执行状态（2026-11-28）

| 阶段 | 状态 | 证据 |
|---|---|---|
| P0 文档/资源 | 完成 | 本文件、原话、验收清单；GitHub `b48dead` |
| P1 扫描/存储/查询/工具/CLI | 完成核心 | `tests/file-map.test.ts` 15/15；`scripts/file-map-blackbox.sh` 通过 |
| P2 GLM 摘要 | 基础完成，待真机 | 真实 `glm-4-flash` 1 次调用摘要 2 文件；429/断点待测 |
| P3 项目导出/UI | 未开始 | `map export`、dashboard 面板无 |
| P4 后台 24h | 脚本已写，未跑 | `scripts/systemd/*`、`scripts/install-reasonix-mapd.sh` |
| P5 验收/版本 | P1 工程门通过；24h 未跑 | `--version` = `0.53.1-vision.9`；smoke PASS；全量 310/310 |

## 10. 技术决策记录（ADR）

| ID | 决策 | 理由 | 不选另一个的原因 |
|---|---|---|---|
| D1 | 地图存 `~/.reasonix/file-map/`，不进 Git | 隐私、体积、本机路径 | 不进项目 `docs/`：会泄露绝对路径/隐私，且仓库膨胀 |
| D2 | JSONL 而非 SQLite | 无原生依赖、可流式、可 `rg`、断点简单 | SQLite 需 `better-sqlite3` 原生编译，跨平台麻烦 |
| D3 | 默认模型 `glm-4-flash` | 实测 200/0.8s，免费稳定 | `glm-4.7-flash` 本次 429；`glm-4.5-flash` reasoning 吃 token |
| D4 | 内容 hash（大文件采样） | 只改 mtime 不重复调用；大文件不整读 | 只靠 mtime 会误判；只靠 size 不可靠 |
| D5 | 后台 systemd user timer + nice/ionice | 不打扰、可重启续跑、Linux 标准 | 纯 cron 无 nice/ionice；常驻进程占内存 |
| D6 | `file_map` 工具只返回 top-N 摘要 | 省 token、不让模型看全图 | 把地图注入 prompt 会更贵，违背目标 |
| D7 | `code-map-ai` 只作结构补充 | 18.2× 压缩，但本次输出无文件路径 | 单独用它定位会找不到文件；配 `navkeeper locate` |
| D8 | GLM 不做网页 AI 路由 | 用户明确“最傻、跳过” | 之前适配保留但不路由 |
| D9 | 全盘索引在用户本机/32 核跑 | 当前沙箱 2C4G，不适合全盘 | 在沙箱跑会污染/超时，且不是用户电脑 |

## 11. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| GLM 免费额度/429 | 地图铺得慢 | 200–300/天、随机间隔、退避、断点；本地模板兜底 |
| 全盘隐私 | 密钥/聊天/浏览器数据泄露 | 排除目录 + secret 标记 + 不读内容 + 不交 GLM + 地图 0600 |
| 文件太多 | 首日铺不完 | 元数据先全量；GLM 只做高价值/老文件；新文件直接搜 |
| 摘要编造 | 地图指错文件 | 只给文件头/标题；校验路径；低置信标注；保留原文入口 |
| JSONL 变大 | 查询慢/内存高 | 流式扫描；按 root/前缀分片；查询只读索引摘要；定期 compact |
| 多进程写坏 | 地图损坏 | 单实例 lock；临时文件 + rename；启动校验/备份 |
| `code-map-ai` 无路径 | 定位失败 | 只用结构；定位走 `navkeeper locate`/`rg` |
| Windows 路径/权限 | 跨平台失败 | 统一 `/`；PowerShell 包装；不跟随 symlink；文档给 Windows 步骤 |
| 用户误以为“全盘一天完成” | 验收争议 | 本文件明确“首日 1k–3k 摘要，7 天 80% 文本”；未达标不写完成 |

## 12. 本次已完成 / 未完成（诚实状态）

**已完成（P1 核心，2026-11-28）**

- 资源盘点：GLM 免费接口、Quark 登录态、GitHub token、nav-keeper 新旧版、code-map-ai、rg/navkeeper 实测。
- 需求原话、规划、验收清单、状态双图，已提交 GitHub（`b48dead`）。
- P1 代码：`file-map-scanner.ts`、`file-map-store.ts`、`file-map-query.ts`、`file-map-service.ts`、`file-map-tool.ts`、`cli/commands/map.ts`；`file_map` 已挂进 code 模式。
- 白盒：`tests/file-map.test.ts` 15/15；黑盒：`scripts/file-map-blackbox.sh` 通过；真实 GLM 小样：1 次调用摘要 2 个文件。
- 冒烟：`SMOKE PASS (0.53.1-vision.9)`；16 按钮/15 面板、10 个网页 AI/GLM 按钮全过。
- `npm run lint`、`npm run typecheck`、`npm run build` 通过。
- 已 bump 到 `0.53.1-vision.9`，`--version` 已核对；文档明确写“P1 内测，非完整 v9 发布”。

**未完成（不得冒充）**

- P2 完整：429 错误码分类、预算 200–300/天、断点续跑的真机验证；目前只有基础批量/预算。
- P3：项目地图 `map export`、dashboard 面板、更多 UI 按钮。
- P4：systemd 单元已写但未在本机安装/跑 24h；`--idle` 只在 CLI 做了负载门限。
- 白盒 W06（改名按 hash 复用）、W12/W13（429/坏 JSON）、W17（空目录/无权限）、W18（Windows 路径）尚未测。
- 黑盒 B04/B07/B09/B11/B12/B13/B14 尚未跑。
- 现有 `glm_file_map` 仍是旧实现（当前工作区 220 样本），尚未替换；旧面板仍可用。
- 夸克/GitHub 备份证据、部署指引更新、0.53 全量回归（本轮全量 vitest 需重跑确认）。

## 13. 下一步（按顺序）

1. 提交本规划、原话、验收清单、状态双图到 GitHub；确认 commit hash。
2. P1：只做扫描/增量/查询 + 白盒，不调 GLM。
3. P2：接 `glm-4-flash` 摘要器；先用 20 个文件小样验证，再放量。
4. P3：接 `file_map` 工具和 CLI；用真实问题测 token。
5. P4：daemon + systemd；在本机/32 核跑 24h。
6. P5：黑盒 + 验收清单逐条打勾 + 版本号 + 部署指引。

## 14. 参考

- `docs/需求/2026-11-28-GLM文件地图-原话.md`
- `docs/验收基准/GLM文件地图-验收清单-v1.md`
- `docs/验收基准/本地部署与验收指引-vision.8.md`
- `docs/验收基准/reasonix-0.53-豆包派活路由与验收-v2.md`
- 全局规则：`foweh/ai-dev-protocol` 的 `AGENTS.md`、`01-流程/开发前-规划.md`、`01-流程/开发后-验收.md`、`02-代码标准/编码与注释.md`、`03-AI资源调度/资源矩阵.md`
- 外部工具：`foweh/nav-keeper`、`foweh/code-map-ai`、`ast-grep`、`ripgrep`、`zoekt`
