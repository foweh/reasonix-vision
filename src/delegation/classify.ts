/** Decide whether a task is a simple greenfield job for Doubao or must stay with 0.53. */

import type { DelegationDecision } from "./types.js";

const GREENFIELD = /(做个|做一个|写个|写一个|生成一个|生成|搭建|新建|从零|给我代码|出代码)/i;
const WEB = /(网站|网页|页面|前端|html|小游戏|落地页|生日|个人主页|官网|单页)/i;
const REPO =
  /(改一下|修改|修复|重构|现有|仓库|项目里|src\/|接口|数据库|登录|支付|权限|部署|迁移|单元测试|依赖|组件库)/i;

export function classifyDelegation(task: string): DelegationDecision {
  const t = task.replace(/\s+/g, " ").trim();
  if (!t) return { mode: "self", reason: "空任务，留在 0.53" };
  if (REPO.test(t)) {
    return { mode: "self", reason: "命中仓库/复杂信号，留在 0.53" };
  }
  if (!GREENFIELD.test(t)) {
    return { mode: "self", reason: "没有新建交付信号，留在 0.53" };
  }
  if (!WEB.test(t)) {
    return { mode: "self", reason: "不是网页/前端类简单绿地，留在 0.53" };
  }
  return { mode: "delegate", worker: "doubao", reason: "简单绿地网页 → 豆包生成，0.53 审查" };
}

export function slugForTask(task: string): string {
  const latin = task
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  if (latin.length >= 4) return latin;
  let hash = 0;
  for (const ch of task) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return `task-${hash.toString(16).slice(0, 8)}`;
}
