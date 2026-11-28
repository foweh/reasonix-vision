# Reasonix 0.53.1-vision.9（文件地图 P1）本地部署与验收

> 适用：Linux/macOS 本机或 32 核服务器；Windows 建议 WSL2。
> 版本：`0.53.1-vision.9`；提交以 `git log -1 --oneline` 为准。这是 P1 内测，不是完整 v9。
> 密钥：GLM key 只放 `~/.config/glm/key` 或环境变量，禁止提交仓库。

## 1. 下载与构建

```bash
git clone https://github.com/foweh/reasonix-vision.git
cd reasonix-vision
git checkout main
git log --oneline -1          # 应为本轮 feat(file-map)... 提交
npm ci
npm run build
node dist/cli/index.js --version   # 0.53.1-vision.9
# 可选：把 reasonix 命令装进 PATH
npm link && reasonix --version
```

要求：Node 22+；内存 ≥4GB；`npm ci` 失败先检查网络/镜像源，不要删 `package-lock.json`。

## 2. GLM 免费 key（只给地图摘要用）

```bash
mkdir -p ~/.config/glm
printf '%s\n' '你的 key' > ~/.config/glm/key
chmod 600 ~/.config/glm/key
```

可选环境变量：`GLM_API_KEY`。默认模型 `glm-4-flash`，默认日预算 250 批（每批最多 5 文件）。

## 3. 先做一次无 GLM 扫描（安全、免费）

```bash
node dist/cli/index.js map scan --root "$HOME" --max-glm 0
node dist/cli/index.js map status --root "$HOME"
node dist/cli/index.js map find "GlmPanel" --root "$HOME" --limit 5
```

建议先只扫工作区，确认再扫全盘：

```bash
node dist/cli/index.js map scan --root "$HOME/Doubao" --max-glm 0
```

## 4. 小预算真实摘要

```bash
node dist/cli/index.js map update --root "$HOME/Doubao" --max-glm 1
node dist/cli/index.js map find "文件地图" --root "$HOME/Doubao" --limit 5
```

`--max-glm` 按“批”计数，1 批最多 5 个文件；失败/无 key 时保留 pending，不把失败当成功。

## 5. 安装低优先级定时器（可选；目前未做 24h 真机验收）

```bash
bash scripts/install-reasonix-mapd.sh --root "$HOME"
systemctl --user enable --now reasonix-mapd.timer
systemctl --user list-timers | grep reasonix
journalctl --user -u reasonix-mapd -n 50
```

无 systemd 用 cron：

```cron
@reboot sleep 600; nice -n 19 ionice -c3 node /绝对路径/reasonix-vision/dist/cli/index.js map update --root "$HOME" --max-glm 250 --idle
```

`--idle` 的负载门限是 `load1/cpus <= 0.3`；不满足就跳过，不抢 CPU。

## 6. 验收（照 MD 逐条打勾）

```bash
npx vitest run tests/file-map.test.ts
bash scripts/file-map-blackbox.sh
npm run lint
npm run typecheck
npm run build
git diff --diff-filter=D desktop-v0.53.0..HEAD   # 必须为空
```

逐条对照：

- 需求/实现：`docs/交付对照/2026-11-28-GLM文件地图-P1.md`
- 白盒/黑盒用例：`docs/验收基准/GLM文件地图-验收清单-v1.md`
- 证据：`docs/验收基准/证据/文件地图-P1-2026-11-28.md`
- 规划：`docs/规划/GLM全盘文件地图与工程规范-v1.md`

## 7. 还没做完，不要按“完整 v9”验收

- 24h 真机、systemd 真机 enable、dashboard 文件地图面板、`map export`。
- 429/1305 真实退避、坏 JSON 故障注入、`--max-glm 2`、断点续跑 kill 测试。
- 空/无权限目录、Windows 路径、真实 `GlmPanel` 工具调用和 15 面板/16 按钮回归。
- 旧 0.53 的豆包云电脑 4 文件、手机号登录自动化、额度状态机等仍未闭环。
