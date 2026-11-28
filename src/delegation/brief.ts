/** The strict work order sent to Doubao. Keep it deterministic so review can be automated. */

export function singleLinePrompt(text: string): string {
  return text
    .replace(/\s*\n\s*/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
}

export function buildDoubaoBrief(task: string, slug: string, feedback?: string): string {
  const retry = feedback
    ? `\n上一次产物没有通过审查，失败项如下，请只修这些，不要改其他文件：\n${feedback}\n`
    : "";
  return `你是一个外包前端/后端开发者。请完成下面的简单网站任务，并只输出完整文件，不要解释。

任务：
${task}

交付目录名：${slug}
${retry}
必须输出这些文件（每个文件一个代码块，代码块第一行写文件名）：
1. index.html —— 完整 HTML，包含页面标题和任务要求的正文；
2. styles.css —— 完整 CSS；
3. server.js —— 零依赖 Node 服务：GET / 返回同目录 index.html，GET /health 返回 {"ok":true}，端口用 process.env.PORT || 3000；
4. README.md —— 运行方法。

硬性要求：
- 不要外链 CDN、外部脚本、外部字体；所有样式和脚本本地化；
- 不要写密钥、Cookie、私有地址；
- 不要只给片段，不要用“省略”；
- 代码块格式示例：
\`\`\`index.html
<!doctype html>...
\`\`\`
- 如果某项做不了，直接说“做不到：原因”，不要编。
`;
}
