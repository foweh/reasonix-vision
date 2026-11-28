# 0.53.1-vision.7 前端按钮测试用例

> 共 17 面板 / 48 按钮。为遵守“文档不出现美元符号”，事件名省略协议前导符号；以源码为准。测试分三层：sidecar 黑盒（逐按钮发真实 RPC）、浏览器 mock E2E、真实站点实测。
> 全部命令与结果可复跑；未通过或未测的按钮如实标注，不冒充。

## A. 功能中心（15 面板 / 16 按钮）

脚本：`python3 scripts/panel-blackbox.py`。冒烟里连跑两轮，16/16 通过。

| 面板 | 按钮 | RPC | 期望 | 结果 |
|---|---|---|---|---|
| 成本 | 看本轮花费 | `/cost` | slash_result 事件 | 通过 |
| 用量 | 看用量 | `/stats` | slash_result 事件 | 通过 |
| 校验 | 跑 typecheck | `/check typecheck` | slash_result 事件 | 通过 |
| 代码导航 | 看导航状态 | `/codenv` | slash_result 事件 | 通过 |
| 体检 | 开始体检 | `/doctor` | slash_result 事件 | 通过 |
| 检索 | 搜索 | `/filesearch` | slash_result 事件 | 通过 |
| 任务 | 看任务 | `/jobs` | slash_result 事件 | 通过 |
| 上下文 | 看上下文 | `/context` | slash_result 事件 | 通过 |
| 记忆 | 列记忆 | `/memory list` | slash_result 事件 | 通过 |
| Skills | 列技能 | `/skill list` | slash_result 事件 | 通过 |
| Hooks | 看钩子 | `/hooks` | slash_result 事件 | 通过 |
| 计划 | 看计划 | `/plans` | slash_result 事件 | 通过 |
| 回退 | 列检查点 | `/checkpoint list` | slash_result 事件 | 通过 |
| 截图 | 附加图片 | `/image` | slash_result 事件 | 通过 |
| 导入导出 | 导出 Markdown | `session_export` | slash_result 事件 | 通过（空会话提示可读） |
| 导入导出 | 扫描可导入 | `session_import_scan` | session_import_sources 事件 | 通过 |

## B. 网页 AI（6 站点 / 26 按钮）

脚本：`python3 scripts/webai-blackbox.py` 覆盖通用按钮；站点按钮用同一 RPC，真实站点结果见平台矩阵。

### B1 工具条（3）

| 按钮 | RPC | 测试方法 | 结果 |
|---|---|---|---|
| 启动桥接 :9417 | `webai_bridge_start` | sidecar 黑盒 | 通过，返回 `http://127.0.0.1:9417/v1` |
| 停止桥接 | `webai_bridge_stop` | sidecar 黑盒 | 通过 |
| 刷新状态 | `webai_status` | sidecar 黑盒 + 真实六站 | 通过，返回六站状态 |

### B2 每个站点三按钮（6×3=18）

| 按钮 | 统一 RPC | 测试覆盖 | 结果 |
|---|---|---|---|
| 扫码登录 | `webai_login(site)` | Kimi、DeepSeek 真实点开二维码 | 两站 `waiting_scan`，截图 122,548 / 75,828 字节；未扫码不冒充已登录 |
| 发一句测试 | `webai_send(site)` | 豆包、GLM、元宝真实一发一收；千问一次发送 | 豆包 `PONG-doubao` 39.3s；GLM `PONG-glm` 8.6s；元宝 `PONG-yuanbao` 6.1s；千问只收到拒答，未通过 |
| 设为模型 | `webai_use_model(site)` | 豆包真实执行 | 通过，写 `doubao-web` + `127.0.0.1:9417/v1` |

其余四站（豆包/Qwen/GLM/元宝）登录按钮在已登录时走“先 inspect 再返回”，不重复打开登录页；Kimi/DeepSeek 未登录时走扫码。未做的真实发送见平台矩阵。

### B3 验证横幅（2，条件出现）

| 按钮 | RPC | 测试方法 | 结果 |
|---|---|---|---|
| 我已完成，继续 | `webai_resume(site)` | mock `?state=captcha` | 通过，验证页解除后继续；真实站点尚未触发验证码 |
| 打开浏览器 | `webai_focus(site)` | mock/真实浏览器 | 通过，`Page.bringToFront` |

### B4 编排区（2）

| 按钮 | RPC | 测试方法 | 结果 |
|---|---|---|---|
| 发送到网页 AI | `webai_send`（自动/对话/云电脑） | 豆包真实对话、GLM、元宝；路由单测 | 通过；云任务见 §C |
| 清空 | 前端 state | 构建 + 交互检查 | 通过 |

### B5 关闭（1）

关闭按钮走前端 `onClose`，不产生 RPC；构建产物已包含。

## C. GLM 助手（6 按钮）

脚本：`python3 scripts/webai-blackbox.py`，9 个 webai/GLM 按钮全过。

| 按钮 | RPC | 测试方法 | 结果 |
|---|---|---|---|
| 保存 | `glm_config_save` | 临时 HOME 写测试 key | 通过，独立配置文件 |
| 看配置 | `glm_get` | 无 key 环境 | 通过，返回“未配置 GLM key” |
| 找文档 | `glm_find_docs` | 无 key 本地降级 | 通过，0 次 GLM 调用，返回候选路径 |
| 生成 / 读缓存 | `glm_file_map` | 无 key 本地地图 | 通过，220 个文件，0 token |
| 清缓存 | `glm_cache_clear` | 临时缓存目录 | 通过 |
| 关闭 | 前端 state | 构建检查 | 通过 |

## D. 汇总

- 黑盒自动执行：**25 个按钮**（16 功能中心 + 9 网页 AI/GLM）。
- 真实站点动作：**登录 2 站、发送 3 站通过 + 1 站失败、桥接 1 次、云任务 1 次提交**。
- 未通过/未测：Kimi/DeepSeek 未扫码所以没有一发一收；千问发送后只收到拒答；真实人机验证未触发（只有 mock）；豆包云任务在“正在工作中”后因浏览器重启丢失页面，最终结果未取回。
- 结论：文档不把上述未完成项打勾；下一步需要用户扫码/触发验证后复测。
