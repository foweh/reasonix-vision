export type WebAiIntent = "image" | "write" | "qa" | "task" | "compare" | "other";
export type WebAiMode = "chat" | "cloud";

export interface RouteInput {
  site: string;
  intent: WebAiIntent;
  taskName: string;
}
export interface RouteDecision {
  site: string;
  mode: WebAiMode;
  fresh: boolean;
  taskKey: string;
  reason: string;
}

const TASK_WORDS =
  /(做文件|写文件|生成文件|跑代码|运行代码|装环境|安装|部署|云电脑|工作|帮我做|执行)/i;
const IMAGE_WORDS = /(生图|画图|画一张|画个|改图|修图|图片|海报|logo|插画|照片)/i;
const COMPARE_WORDS = /(对比|比较|横评|哪个好|选型)/i;

export function inferIntent(text: string): WebAiIntent {
  if (IMAGE_WORDS.test(text)) return "image";
  if (COMPARE_WORDS.test(text)) return "compare";
  if (TASK_WORDS.test(text)) return "task";
  if (/(写|文案|报告|总结|翻译|分析|问|怎么|为什么)/.test(text)) return "write";
  return "other";
}

export function routeTask(site: string, intent: WebAiIntent, taskName: string): RouteDecision {
  const name = normalizeTaskName(taskName);
  if (intent === "task") {
    if (site === "doubao")
      return {
        site,
        mode: "cloud",
        fresh: true,
        taskKey: `${site}:cloud:${name}`,
        reason: "派活 → 豆包云电脑，按任务类型各开一条新工作任务",
      };
    return {
      site,
      mode: "chat",
      fresh: true,
      taskKey: `${site}:chat:task:${name}`,
      reason: `${site} 无云电脑入口 → 改开新对话`,
    };
  }
  if (intent === "compare") {
    return {
      site,
      mode: "chat",
      fresh: true,
      taskKey: `${site}:chat:compare:${name}`,
      reason: "跨平台对比 → 每站一条对话",
    };
  }
  return {
    site,
    mode: "chat",
    fresh: false,
    taskKey: `${site}:chat:${intent}`,
    reason: "问答/生图/写作 → 对话模式，同一条对话续用",
  };
}

export function shouldReuseTask(mode: WebAiMode, fresh: boolean, knownTaskUrl?: string): boolean {
  return mode === "cloud" && !fresh && Boolean(knownTaskUrl);
}

export function normalizeTaskName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim().slice(0, 40);
  return trimmed || "default";
}
