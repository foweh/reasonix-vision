# vision.7 证据目录

- `vision.7-实测输出.txt`：六站登录态、真实一发一收、桥接、云电脑、拟人点击、找文件 token、冒烟与黑盒汇总。
- `扫码-kimi.png`：Kimi 登录二维码，采集时状态 `waiting_scan`，122,548 字节。二维码有时效，验收时需重新点“扫码登录”。
- `扫码-deepseek.png`：DeepSeek 微信扫码 iframe 截图，采集时状态 `waiting_scan`，75,828 字节。同样有时效。

说明：证据是当时浏览器真实画面，不是设计稿；二维码过期不代表适配链路失败，重新登录即可刷新。

- `doubao-image-page.png`：豆包“生成纯红色圆形图片”对话页真实截图，2026-11-28 08:30。
- `doubao-image-green.png`：修复后真实生成并下载的纯绿色圆形图片，2026-11-28 09:23，1,960,911 字节。
- `doubao-image-live.log`：真实 send 日志，17.3 秒返回 `[图片]` 与图片 URL。
- `doubao-image-sidecar.log`：sidecar RPC 不传 intent 的真实生图日志，19.0 秒返回 `[图片]`。
- `token-compare-053.txt`：0.53.0 与 vision.7 同根目录固定开销、按钮、思考档对比；13,629 vs 13,628。
- `token-live-1128.txt`：真实 DeepSeek key 的 5 个任务 usage 对比；代码任务少 115/96 completion，短聊天持平。
- `token-live/`：真实 DeepSeek key 的 6 份 transcript（数组去重、deepClone、涨降价题，各版一份），含 usage。
