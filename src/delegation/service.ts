/** Foreman service: classify, send to Doubao, stage artifacts, review, commit. */

import { basename } from "node:path";
import type { WebAiManager } from "../webai/session.js";
import {
  parseDelegationArtifacts,
  parseDelegationCodeBlocks,
  writeDelegationArtifacts,
} from "./artifacts.js";
import { buildDoubaoBrief, singleLinePrompt } from "./brief.js";
import { classifyDelegation, slugForTask } from "./classify.js";
import { commitDelegation } from "./commit.js";
import { reviewDelegation } from "./review.js";
import type { DelegationResult, DelegationReview } from "./types.js";

export class DelegationService {
  constructor(private readonly webai: WebAiManager) {}

  async delegate(rootDir: string, task: string, feedback?: string): Promise<DelegationResult> {
    const started = Date.now();
    const decision = classifyDelegation(task);
    if (decision.mode === "self") {
      return {
        mode: "self",
        task,
        slug: slugForTask(task),
        files: [],
        checks: [],
        passed: false,
        elapsedMs: Date.now() - started,
        text: "",
        reason: decision.reason,
      };
    }
    const slug = slugForTask(task);
    // Doubao 的 contenteditable 会把多行拆成多条消息；压成一行再发，避免 brief 被截断。
    const prompt = singleLinePrompt(buildDoubaoBrief(task, slug, feedback));
    let reply: Awaited<ReturnType<WebAiManager["send"]>>;
    try {
      reply = await this.webai.send({
        site: "doubao",
        prompt,
        taskName: slug,
        // 用户要求：派代码任务必须选云电脑；生图才是对话模式。
        mode: "cloud",
        intent: "task",
        fresh: true,
        expectFiles: 4,
      });
    } catch (err) {
      return {
        mode: "delegate",
        worker: "doubao",
        browserMode: "cloud",
        task,
        slug,
        files: [],
        checks: [],
        passed: false,
        elapsedMs: Date.now() - started,
        text: "",
        reason: (err as Error).message,
      };
    }
    const artifacts = reply.codeBlocks?.length
      ? parseDelegationCodeBlocks(reply.codeBlocks)
      : parseDelegationArtifacts(reply.text);
    if (artifacts.length === 0) {
      return {
        mode: "delegate",
        worker: "doubao",
        browserMode: "cloud",
        task,
        slug,
        files: [],
        checks: [{ name: "artifacts", ok: false, detail: "豆包回复里没有可解析的文件" }],
        passed: false,
        elapsedMs: Date.now() - started,
        text: reply.text,
        reason: "豆包没有返回完整文件；不落盘、不冒充完成",
      };
    }
    const written = writeDelegationArtifacts(rootDir, slug, artifacts);
    const review = await reviewDelegation(written.dir);
    return {
      mode: "delegate",
      worker: "doubao",
      browserMode: "cloud",
      task,
      slug: basename(written.dir),
      dir: written.dir,
      files: written.files,
      checks: review.checks,
      passed: review.passed,
      elapsedMs: Date.now() - started,
      text: reply.text,
      reason: review.passed ? undefined : review.failures.join("；"),
    };
  }

  async review(dir: string): Promise<DelegationReview> {
    return reviewDelegation(dir);
  }

  async commit(
    rootDir: string,
    dir: string,
  ): Promise<{ ok: boolean; commit?: string; reason?: string }> {
    return commitDelegation(rootDir, dir);
  }
}
