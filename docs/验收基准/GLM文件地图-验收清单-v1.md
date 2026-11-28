# GLM 文件地图验收清单 v1

> 版本：`0.53.1-vision.9` 的「文件地图 P1」内测 ｜ 基线：`desktop-v0.53.0` / `0.53.1-vision.8`
> 状态：**P1 核心已实现并测过；P2–P5 未完成**。`[ ]` 表示整体验收未过，不能因为“代码写了”就改成 `[x]`。
> 验收方法：逐条对照 `docs/规划/GLM全盘文件地图与工程规范-v1.md`，只认证据，不认口头“完成”。

## 1. 需求对照

| ID | 用户要求 | 实现内容 | 证据 | 结果 |
|---|---|---|---|---|
| R1 | GLM 生成全盘“文件在哪、干什么”的地图 | P1 扫描/hash/查询 + GLM 批量摘要基础 | W01/W02、黑盒 scan | P1 部分 |
| R2 | 地图自己运行、自动更新 | systemd timer/脚本已写，未真机 enable | `scripts/systemd/*` | 未跑 |
| R3 | CPU 空闲时更新、占用低 | systemd `Nice=19`/idle IO + CLI `--idle` 负载门限 | 脚本已写；B07 未跑 | 未跑 |
| R4 | 对比 hash 增量更新 | `file-map-scanner.ts` 内容 hash + mtime/size 预判；已有增量测试 | W02/W03/W04 | P1 部分 |
| R5 | 老文件优先，新文件可直接搜 | 待实现队列优先级 + 查询回退 | 待填 | 未实现 |
| R6 | 地图本机存，Reasonix 按需查，不塞上下文 | `file_map` top-N 工具已注册；只返回摘要 | `src/glm/file-map-tool.ts`、setup | P1 部分 |
| R7 | 搜资料/代码主要用工具 | 工具矩阵已写；本轮实测 rg/navkeeper/code-map-ai 成本 | 本规划 §4.7/§5 | 部分 |
| R8 | 多语言代码定位 | 实测 `rg`/`navkeeper locate`/`code-map-ai`；地图按路径/符号兜底 | W15、黑盒 find | P1 部分 |
| R9 | 严格代码/文档/打包规范 | 新增文件进 `src/glm`、测试进 `tests`、脚本进 `scripts`；lint/typecheck/build 过 | 本规划 §6、工程门 | P1 通过 |
| R10 | 需求原话、交付对照、变更控制 | 原话/规划/验收已建；交付对照按 P1 更新 | 本文件 + 原话 | P1 部分 |
| R11 | 资源调度：夸克/GitHub/云服务器/豆包 | 资源已盘点；Quark/GitHub 凭证可用；本轮未真正跑豆包云电脑 | 本规划 §3.3 | 部分 |
| R12 | 白盒 + 黑盒 + 用例 | 15 项白盒 + 黑盒脚本；部分用例未覆盖 | `tests/file-map.test.ts`、`scripts/file-map-blackbox.sh` | P1 部分 |
| R13 | 版本号标注、不冒充 | 已 bump 到 `0.53.1-vision.9`，并明确标注“P1 内测，非完整 v9” | `--version`；README | 已标注 |

## 2. 工程门（实现后必须全过）

- [x] `git diff --diff-filter=D desktop-v0.53.0..HEAD` 输出为空（0.53 后端零删除）；实际 deleted=0。
- [x] `npm run lint` 通过（767 files）。
- [x] `npm run typecheck` 通过。
- [x] `npx vitest run` 全量通过：310 文件 / 3888 通过 / 9 跳过；本轮新增日预算用例后 `tests/file-map.test.ts` 15/15；4 个 UI 文件因并发构建阻塞，单独复跑 4/4、8 项通过。
- [x] `bash scripts/smoke-vision8.sh` 通过：`SMOKE PASS (0.53.1-vision.9)`；16 按钮/15 面板、10 个网页 AI/GLM 按钮、文件地图黑盒全过。
- [x] 功能中心黑盒：15 面板 + 16 按钮通过（`ALL PASS: 16 buttons, 15 panels`）。
- [x] 网页 AI 黑盒：10 按钮通过（`ALL PASS: 10 webai/GLM buttons`）。
- [x] 版本号 `node dist/cli/index.js --version` 输出 `0.53.1-vision.9`（P1 内测，非完整 v9 发布）。
- [x] README 顶部状态已更新为 v9 文件地图 P1；验收证据已补。部署指引待补。

## 3. 白盒用例（实现后填结果）

| ID | 场景 | 期望 | 实测 | 结果 |
|---|---|---|---|---|
| W01 | 首次扫描 3 文件 2 目录 | 条目数/role 正确 | 4 files/3 dirs, .env=secret, node_modules skipped | [x] |
| W02 | 未变重扫 | 0 pending、0 GLM | `scan` unchanged=4, summarized=0 | [x] |
| W03 | 改 1 文件 | 只 1 条变化 | `scan` modified=1, unchanged=3 | [x] |
| W04 | 只 touch | hash 不变、不重摘要 | `touch` 后 modified=0、unchanged=4 | [x] |
| W05 | 删除 | stale → 第二轮删除 | 单测覆盖 | [x] |
| W06 | 改名同内容 | hash 复用摘要 | 待填 | [ ] |
| W07 | >1 MiB 文件 | sampled hash、不整读 | 单测覆盖（sampled hash） | [x] |
| W08 | png/zip | 只元数据、不交 GLM | 单测覆盖（binary） | [x] |
| W09 | `.env`/`id_rsa` | secret、不读内容 | 单测 + 黑盒 `.env`=secret | [x] |
| W10 | node_modules/.git | 不进入 entries | 黑盒 `skipped=2` / 单测 | [x] |
| W11 | 符号链接环 | 不跟随、不崩溃 | 单测覆盖 | [x] |
| W12 | GLM 429/1305 | 退避后成功 | 未做真实故障注入 | [ ] |
| W13 | GLM 坏 JSON | 重试 1 次 → 本地模板 | 未做真实故障注入 | [ ] |
| W14 | 预算 250 耗尽 | 停止、次日续跑 | 黑盒 `--max-glm 0` 通过；250 真机未跑 | [ ] |
| W15 | 查询排序 | 精确符号 top-1；概念 top-3 | 黑盒 `GlmPanel` top-1、`button` top-1 | [x] |
| W16 | 双进程写 | lock 生效、JSONL 不坏 | 单测覆盖（lock） | [x] |
| W17 | 空/无权限目录 | 0 或跳过、不崩溃 | 未覆盖 | [ ] |
| W18 | Windows 路径 | 统一 `/`、不重复 | 未覆盖 | [ ] |

## 4. 黑盒用例（实现后填结果）

| ID | 场景 | 步骤 | 期望 | 实测 | 结果 |
|---|---|---|---|---|---|
| B01 | 初始化 | `reasonix map scan --root <tmp>` | 输出统计、地图存在 | files=4 dirs=3；黑盒通过 | [x] |
| B02 | 增量 | 改 1 文件后 `map update` | 1 changed、GLM ≤1 批 | 单测/黑盒 scan modified=1；update 0 预算验证 | [x] |
| B03 | 查询 | `reasonix map find "GLM 面板在哪"` | 首条 `glm-panel.tsx`、≤300 token | `GlmPanel` 首条 `glm-panel.tsx` | [x] |
| B04 | 工具 | code 模式问“GLM 面板在哪” | 调 `file_map`/`locate`，不整读 | 待填 | [ ] |
| B05 | 精确词 | 问“GlmPanel 在哪” | `rg`/`locate` 命中、0 GLM | 黑盒 find 命中、0 GLM | [x] |
| B06 | 中文概念 | 问“改按钮点击行为” | 候选 + 低置信提示 | 待填 | [ ] |
| B07 | 空闲调度 | 加负载后 `map update --idle` | 跳过并记日志 | 待填 | [ ] |
| B08 | 预算 | `--max-glm 2` | 只 2 批、剩余 pending | `--max-glm 0` 通过；2 批未跑 | [ ] |
| B09 | 断点 | 处理中 kill 后重启 | 不重做已完成 | 待填 | [ ] |
| B10 | 隐私 | 扫描含 `.env` 目录 | 不进 GLM/摘要 | 单测 + 黑盒 secret | [x] |
| B11 | 导出 | `map export --project <repo>` | `docs/state/文件地图.md` 无绝对路径 | 待填 | [ ] |
| B12 | 24h | 真机跑一天 | 无崩溃、预算内、覆盖率报告 | 待填 | [ ] |
| B13 | 版本 | `reasonix --version` | `0.53.1-vision.9` | 实际输出 `0.53.1-vision.9` | [x] |
| B14 | 回归 | smoke + 全量 vitest | 全绿、0 删除 | smoke PASS；310/310 文件通过（主跑+4 单独复跑）；deleted=0 | [x] |

## 5. 按钮/面板测试（若新增 UI）

> 当前规划不新增 dashboard 面板也可交付；若新增“文件地图”面板，必须补下表。

| 控件 | 用例 | 期望 | 结果 |
|---|---|---|---|
| 打开地图面板 | 点击入口 | 面板出现、无布局跳动 | [ ] |
| 查询输入框 | 输入“GLM 面板在哪” | 结果 ≤5 条、可点击定位 | [ ] |
| 查询按钮 | 空输入 | 禁用/提示，不发 RPC | [ ] |
| 重建按钮 | 点击 | 先确认范围，再启动；不重复启动 | [ ] |
| 状态区 | 运行中 | 显示扫描/摘要/预算/错误 | [ ] |
| 关闭按钮 | 点击遮罩/ESC | 关闭、不中断后台任务 | [ ] |
| 随机抖动 | 连续点击查询 | 防抖/排队，不并发打爆 | [ ] |

## 6. 验收结论

- 总判定：**P1 核心与工程门通过，整体 v9 未通过**。
- 已完成：扫描/增量/查询/`file_map`/CLI + 15 项白盒 + 黑盒；真实 GLM 小样本 1 次调用成功。
- 未完成：P2 完整 429/250 批次/断点真机、P3 导出/UI、P4 24h；版本已 bump，工程门已过。
- 下一次验收先跑 §3/§4 未测项；未测项保留 `[ ]`，不得写“已完成”。
