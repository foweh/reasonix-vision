# Reasonix 0.53.1-vision.8 前端设计文档 v2

> 底座：`esengine/DeepSeek-Reasonix` tag `desktop-v0.53.0`（下称 0.53）。
> 本文只描述前端。验收总表见 [`reasonix-0.53-验收基准-v15.md`](./reasonix-0.53-验收基准-v15.md)。
> 金额只用人民币；不引入 2.x 前端；后端功能一个不删。
> 为遵守“文档不出现美元符号”，事件名省略协议前导符号；以源码为准。

## 1. 交付形态

- Web dashboard：`dashboard/`（React + Vite），构建产物 `dashboard/dist/app.js`、`app.css`。
- 顶部侧栏新增两个入口：**网页 AI**、**GLM 助手**；原「功能中心」保留。
- 面板总数：**17**（原 15 + 网页 AI + GLM）。
- 按钮总数：**48**（原 16 + 网页 AI 26 + GLM 6）。
- 所有按钮只发本地 RPC 或 CDP 浏览器动作，不把按钮文本塞进聊天框，不触发主模型。
- 版本号显示：`0.53.1-vision.8`。

## 2. 信息架构

```
侧栏
├─ 功能中心（15 面板 / 16 按钮）
│  成本 · 用量 · 校验 · 代码导航 · 体检 · 检索 · 任务
│  上下文 · 记忆 · Skills · Hooks · 计划 · 回退 · 截图 · 导入导出
├─ 网页 AI（6 站点 / 26 按钮）
│  豆包 · Kimi · 千问 · DeepSeek · 智谱 GLM · 腾讯元宝
└─ GLM 助手（6 按钮）
   找文档 · 文件地图 · Key · 缓存 · 独立账
```

## 3. 网页 AI 面板

### 3.1 顶部工具条

| 按钮 | 行为 | 后端 | 主模型 token |
|---|---|---|---|
| 启动桥接 :9417 | 启动 OpenAI 兼容本地桥 | `webai_bridge_start` | 0 |
| 停止桥接 | 停止本地桥 | `webai_bridge_stop` | 0 |
| 刷新状态 | 逐站点探明登录态/二维码/验证码 | `webai_status` | 0 |
| 关闭 | 关闭面板 | 前端 | 0 |

### 3.2 六个站点卡片

每张卡固定三按钮：

| 按钮 | 行为 | 后端 | 说明 |
|---|---|---|---|
| 扫码登录 | 先查登录态；未登录才打开登录页，优先点“登录/扫码登录”，出二维码即停 | `webai_login` | 不自动填账号密码 |
| 发一句测试 | 发“用一句话介绍你自己” | `webai_send` | 真实浏览器发送，主模型 0 token |
| 设为模型 | 写 `baseUrl=http://127.0.0.1:9417/v1`、`model=<site>-web` | `webai_use_model` | 需要本地工具时切回 API 模型 |

状态灯：`未登录` / `等待扫码` / `已登录` / `待人工验证` / `忙` / `错误`。每张卡显示 detail 与当前轮回复摘要。

### 3.3 人机验证横幅

- 条件：任一站点 `needs_human`。
- 展示：CDP 截图的 `data:image/png;base64`，站点名，“任务已暂停，不重试、不猜答案”。
- 按钮：
  - **我已完成，继续** → `webai_resume(site)`，解除挂起。
  - **打开浏览器** → `webai_focus(site)`，把浏览器窗口置前。
- 同一时间只显示一个待验证站点；其他站点继续各自任务。

### 3.4 底部编排

| 控件 | 作用 |
|---|---|
| 站点下拉 | 6 站点选一 |
| 模式下拉 | 自动判定 / 对话 / 云电脑 |
| 任务输入 | 多行文本 |
| 发送到网页 AI | `webai_send`，带 `mode`；自动档由后端路由 |
| 清空 | 只清输入框 |

自动判定规则：

- 生图/改图/写作/问答/分析 → 对话，复用当前会话。
- 派活（做文件、跑代码、装环境、云电脑、工作任务）→ 豆包云电脑，按任务名新开。
- 跨平台对比 → 每站新开一条对话。
- 非豆包站点派活 → 该站没有云电脑，降级为新对话，并在状态里写明原因，不假装有云电脑。

## 4. GLM 助手面板

| 按钮 | 行为 | 后端 | 备注 |
|---|---|---|---|
| 保存 | 写本机 `~/.reasonix/glm.json` | `glm_config_save` | 不写仓库、不进前端日志 |
| 看配置 | 显示模型/baseUrl/是否配置 | `glm_get` | 不回显完整 key |
| 找文档 | 本地粗筛 → GLM 选最多 8 个文件 | `glm_find_docs` | 无 key 时纯本地粗筛，0 token |
| 生成 / 读缓存 | 目录树 + 每文件职责 | `glm_file_map` | 无 key 时本地文件地图，0 token |
| 清缓存 | 清 `~/.reasonix/glm-cache` | `glm_cache_clear` | 不删源码 |
| 关闭 | 关闭面板 | 前端 | 0 |

GLM 账本单独显示“今日调用次数 / 429 次数”，不并入主账，不触发 12 万/日闸。

## 5. 原功能中心（0.53 已交付，保留）

15 个面板：成本、用量、校验、代码导航、体检、检索、任务、上下文、记忆、Skills、Hooks、计划、回退、截图、导入导出。
16 个按钮：一轮黑盒逐一点击，全部 `slash_result 事件` / `session_import_sources 事件`，不产生模型调用。

## 6. 协议与状态

前端 → sidecar：

- `{cmd:"webai_status"|"webai_login"|"webai_send"|"webai_resume"|"webai_focus"|"webai_bridge_start"|"webai_bridge_stop"|"webai_use_model"}`
- `{cmd:"glm_get"|"glm_config_save"|"glm_find_docs"|"glm_file_map"|"glm_cache_clear"}`

sidecar → 前端：

- `webai_state 事件`：站点状态、detail、验证截图。
- `webai_reply 事件`：`site/text/files/mode/taskKey/elapsedMs`；只含该轮 assistant 文本与该轮文件。
- `slash_info 事件`：桥接/状态/设为模型的结果。
- `glm_result 事件`：`kind/cached/raw/paths/files/ledger`。
- `error 事件`：可读错误，前端展示为失败态，不自动重试验证码。

## 7. 0 token 边界

| 动作 | 主模型调用 | 说明 |
|---|---|---|
| 点任意功能中心按钮 | 0 | 本地 slash RPC |
| 扫码登录/刷新状态 | 0 | CDP + DOM |
| 网页 AI 发送/收回复 | 0 | 浏览器侧完成；usage 恒 0 |
| 网页 AI 桥 `/v1/chat/completions` | 0 | 返回 OpenAI 格式，usage 全 0 |
| GLM 找文档/文件地图 | 0（主模型） | GLM 额度单独记账；无 key 时纯本地 |
| 人机验证暂停 | 0 | 不重试、不代答、不计费 |

## 8. 失败态

- Chrome 未开 9222：状态 `browser=offline`，按钮给出“启动 Chrome 调试端口”提示。
- 未登录：`未登录；默认走扫码`，不静默失败。
- 等待扫码：`请用手机扫码登录`，显示二维码截图。
- 人机验证：`needs_human`，横幅暂停。
- 页面改版：`未检测到输入框` / `找不到云电脑入口`，保留站点名与 selector 线索。
- 额度不足：只在可见 toast 提示时展示“额度不足/触发限流，未生成回复；请稍后再试”，不拿历史对话误判。
- 生图：最长等 600 秒；识别 `message_image_content[data-finished=true]`，轮询时置前并滚动触发懒加载，返回 `[图片]` 与该轮图片地址。
- 云任务超时：`云任务仍在执行，已超时等待；请稍后在工作台查看结果`，不伪造完成。

## 9. 验收入口

1. 打开「网页 AI」，点“刷新状态”，确认六站状态灯。
2. 点任一未登录站点“扫码登录”，确认二维码截图；扫码后状态转已登录。
3. 点“发一句测试”，确认 `webai_reply 事件` 落盘且主账 token 不增。
4. 点“启动桥接”，用 OpenAI 客户端请求 `doubao-web`，确认 `usage` 全 0。
5. 打开「GLM 助手」，无 key 点“找文档”“文件地图”，确认本地降级；有 key 再测 GLM 候选。
6. 功能中心 16 按钮跑 `python3 scripts/panel-blackbox.py`；网页 AI/GLM 跑 `python3 scripts/webai-blackbox.py`。

## 网页 AI · 外包监工（vision.8）

在网页 AI 面板底部新增 5 个按钮：交给豆包做、审查产物、退回重做、提交验收、查看产物。状态显示空闲/发送中/等待人工验证/审查中/通过/失败；审查未通过时“提交验收”禁用。简单绿地网页交给豆包，0.53 只做分类、落盘和本地 6 项审查。
