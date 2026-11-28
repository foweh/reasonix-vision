import { type CdpPage, ChromeSession } from "./cdp.js";
import {
  type WebAiIntent,
  type WebAiMode,
  inferIntent,
  routeTask,
  shouldReuseTask,
} from "./router.js";
import { type WebAiSite, getSite } from "./sites.js";

export type WebAiStatus =
  | "logged_out"
  | "waiting_scan"
  | "logged_in"
  | "needs_human"
  | "busy"
  | "error";
export interface WebAiState {
  site: string;
  status: WebAiStatus;
  detail: string;
  updatedAt: string;
  screenshot?: string;
  lastReply?: string;
}
export interface WebAiCodeBlock {
  name?: string;
  lang?: string;
  code: string;
}
export interface WebAiSendResult {
  site: string;
  mode: WebAiMode;
  taskKey: string;
  text: string;
  files: string[];
  codeBlocks: WebAiCodeBlock[];
  elapsedMs: number;
}

type EventSink = (ev: { type: "state"; state: WebAiState }) => void;
function now(): string {
  return new Date().toISOString();
}
function selectorsJson(site: WebAiSite): string {
  return JSON.stringify({
    inputs: site.inputSelectors,
    sends: site.sendSelectors,
    replies: site.replySelectors,
    qr: site.qrSelectors,
    newChat: site.newChatSelectors,
    captcha: site.captchaHints,
  });
}

export class WebAiManager {
  readonly chrome: ChromeSession;
  private states = new Map<string, WebAiState>();
  private taskUrls = new Map<string, string>();
  private humanWaiters = new Map<
    string,
    { resolve: () => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  >();
  private pollTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly emit: EventSink,
    port = 9222,
  ) {
    this.chrome = new ChromeSession(port);
  }

  state(siteId: string): WebAiState {
    return (
      this.states.get(siteId) ?? {
        site: siteId,
        status: "logged_out",
        detail: "尚未检测；点登录开始",
        updatedAt: now(),
      }
    );
  }

  allStates(): WebAiState[] {
    return ["doubao", "kimi", "qwen", "deepseek", "glm", "yuanbao"].map((id) => this.state(id));
  }

  private setState(
    site: string,
    status: WebAiStatus,
    detail: string,
    extra?: Partial<WebAiState>,
  ): WebAiState {
    const state: WebAiState = { site, status, detail, updatedAt: now(), ...extra };
    this.states.set(site, state);
    this.emit({ type: "state", state });
    return state;
  }

  async browserReady(): Promise<boolean> {
    return this.chrome.available();
  }

  async statusAll(): Promise<WebAiState[]> {
    const out: WebAiState[] = [];
    for (const id of ["doubao", "kimi", "qwen", "deepseek", "glm", "yuanbao"]) {
      try {
        const { site, page } = await this.page(id);
        out.push(await this.inspect(site, page));
      } catch (err) {
        out.push(this.setState(id, "error", (err as Error).message));
      }
    }
    return out;
  }

  async page(siteId: string): Promise<{ site: WebAiSite; page: CdpPage }> {
    const site = getSite(siteId);
    if (!site) throw new Error(`unknown site: ${siteId}`);
    if (!(await this.chrome.available()))
      throw new Error(
        "Chrome 未开调试端口 9222；请先启动带 --remote-debugging-port=9222 的 Chrome",
      );
    return { site, page: await this.chrome.pageFor(site) };
  }

  async focus(siteId: string): Promise<void> {
    const { page } = await this.page(siteId);
    await page.bringToFront();
  }

  async login(siteId: string): Promise<WebAiState> {
    const { site, page } = await this.page(siteId);
    this.setState(siteId, "busy", "检查登录态…");
    await page.bringToFront();
    let state = await this.inspect(site, page);
    if (state.status === "logged_in") {
      this.startLoginPoll(site, page);
      return state;
    }
    this.setState(siteId, "busy", "打开登录页…");
    await page.navigate(site.loginUrl);
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 500));
      state = await this.inspect(site, page);
      if (state.status !== "logged_out" || i === 11) break;
    }
    if (state.status === "logged_out") {
      for (const label of site.loginButtonLabels) {
        try {
          await page.humanClickText(label);
          await new Promise((r) => setTimeout(r, 900));
          state = await this.inspect(site, page);
          if (state.status === "waiting_scan" || state.status === "logged_in") break;
        } catch {
          /* try next label */
        }
      }
    }
    this.startLoginPoll(site, page);
    return state;
  }

  private startLoginPoll(site: WebAiSite, page: CdpPage): void {
    const old = this.pollTimers.get(site.id);
    if (old) clearInterval(old);
    const started = Date.now();
    const timer = setInterval(() => {
      void this.inspect(site, page).then((state) => {
        if (state.status === "logged_in" || state.status === "needs_human") {
          clearInterval(timer);
          this.pollTimers.delete(site.id);
        }
      });
      if (Date.now() - started > 180_000) {
        clearInterval(timer);
        this.pollTimers.delete(site.id);
      }
    }, 2000);
    timer.unref?.();
    this.pollTimers.set(site.id, timer);
  }

  async inspect(site: WebAiSite, page: CdpPage): Promise<WebAiState> {
    await page
      .waitFor("document.body && document.body.innerText.length > 200", 6000)
      .catch(() => undefined);
    await new Promise((r) => setTimeout(r, 300));
    const res = await page.evaluate<{
      captcha: boolean;
      qr: boolean;
      input: boolean;
      loginWords: boolean;
      body: string;
    }>(`
      (() => {
        const c = ${selectorsJson(site)};
        const visible = (el) => !!el && el.offsetParent !== null;
        const body = (document.body?.innerText || "").slice(0, 3000);
        const captcha = c.captcha.some((h) => body.includes(h));
        const visibleBigImg = Array.from(document.querySelectorAll('img')).some((img) => {
          if (!visible(img)) return false; const r = img.getBoundingClientRect();
          return r.width >= 80 && r.height >= 80 && /qr|code|base64/i.test((img.getAttribute('src') || '').slice(0, 80));
        });
        const qrIframe = Array.from(document.querySelectorAll('iframe')).some((f) => {
          if (!visible(f)) return false; const r = f.getBoundingClientRect();
          return r.width >= 120 && r.height >= 120 && /qrconnect|weixin|qr/i.test(f.src || '');
        });
        const qr = c.qr.some((s) => visible(document.querySelector(s))) ||
          qrIframe || (/扫码登录|二维码/.test(body) && visibleBigImg);
        const input = c.inputs.some((s) => visible(document.querySelector(s)));
        const loginWords = /扫码登录|登录以同步|请登录|登录后|登录可同步|登录[\\s]*[/][\\s]*注册|账号登录|微信扫码登录|手机号登录/.test(body);
        return { captcha, qr, input, loginWords, body };
      })()
    `);
    if (res.captcha) {
      const screenshot = await page.screenshot().catch(() => "");
      this.setState(site.id, "needs_human", "检测到人机验证，请在浏览器完成", { screenshot });
      await page.bringToFront();
      return this.state(site.id);
    }
    if (res.qr) {
      const screenshot = await page.screenshot().catch(() => "");
      this.setState(site.id, "waiting_scan", "请用手机扫码登录", { screenshot });
      return this.state(site.id);
    }
    if (res.input && !res.loginWords) {
      this.setState(site.id, "logged_in", "已登录，可发送");
      return this.state(site.id);
    }
    if (res.loginWords) {
      this.setState(site.id, "logged_out", "未登录；默认走扫码");
      return this.state(site.id);
    }
    this.setState(
      site.id,
      res.input ? "logged_in" : "logged_out",
      res.input ? "有输入框，可尝试发送" : "未检测到输入框",
    );
    return this.state(site.id);
  }

  async waitForHuman(siteId: string, screenshot: string): Promise<void> {
    this.setState(siteId, "needs_human", "验证未完成，任务已暂停；完成后自动继续", { screenshot });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.humanWaiters.delete(siteId);
        reject(new Error("人机验证等待超时（10 分钟）；任务保留，可重新发起"));
      }, 600_000);
      timer.unref?.();
      this.humanWaiters.set(siteId, { resolve, reject, timer });
    });
  }

  resume(siteId: string): boolean {
    const w = this.humanWaiters.get(siteId);
    if (!w) return false;
    clearTimeout(w.timer);
    this.humanWaiters.delete(siteId);
    w.resolve();
    this.setState(siteId, "busy", "已收到“我已完成”，继续…");
    return true;
  }

  private async clickNewChatIfNeeded(
    site: WebAiSite,
    page: CdpPage,
    fresh: boolean,
  ): Promise<void> {
    if (!fresh) return;
    for (const sel of site.newChatSelectors) {
      try {
        await page.humanClickSelector(sel);
        await new Promise((r) => setTimeout(r, 400));
        return;
      } catch {
        /* next */
      }
    }
    for (const label of site.newChatLabels) {
      try {
        await page.humanClickText(label);
        await new Promise((r) => setTimeout(r, 400));
        return;
      } catch {
        /* next */
      }
    }
    await page.navigate(site.homeUrl);
  }

  private async clickMode(site: WebAiSite, page: CdpPage, mode: WebAiMode): Promise<void> {
    if (mode !== "cloud") return;
    if (!site.supportsCloud) throw new Error(`${site.label} 无云电脑入口，请改用对话`);
    let opened = false;
    for (const label of site.cloudEntryLabels) {
      try {
        await page.humanClickText(label);
        opened = true;
        await new Promise((r) => setTimeout(r, 900));
        break;
      } catch {
        /* next */
      }
    }
    if (!opened) throw new Error(`${site.label} 找不到工作任务入口`);
    for (const label of ["工作设备", "云电脑", "云端电脑"]) {
      try {
        await page.humanClickText(label);
        await new Promise((r) => setTimeout(r, 500));
      } catch {
        /* optional */
      }
    }
  }

  async send(opts: {
    site: string;
    prompt: string;
    intent?: WebAiIntent;
    taskName?: string;
    fresh?: boolean;
    mode?: WebAiMode;
    /** For code-generation tasks: wait until this many DOM code blocks exist. */
    expectFiles?: number;
  }): Promise<WebAiSendResult> {
    const { site, page } = await this.page(opts.site);
    const intent = opts.intent ?? inferIntent(opts.prompt);
    const decision = routeTask(site.id, intent, opts.taskName ?? opts.prompt.slice(0, 30));
    const mode = opts.mode ?? decision.mode;
    const knownTaskUrl = mode === "cloud" ? this.taskUrls.get(decision.taskKey) : undefined;
    const fresh = opts.fresh ?? (mode === "cloud" && knownTaskUrl ? false : decision.fresh);
    const started = Date.now();
    this.setState(
      site.id,
      "busy",
      `发送中 · ${mode === "cloud" ? "云电脑" : "对话"}${fresh ? " · 新会话" : ""}`,
    );

    await page.bringToFront();
    await this.inspect(site, page);
    if (this.state(site.id).status === "needs_human")
      await this.waitForHuman(site.id, this.state(site.id).screenshot ?? "");

    if (mode === "cloud") {
      if (shouldReuseTask(mode, fresh, knownTaskUrl)) {
        if ((await page.evaluate<string>("location.href")) !== knownTaskUrl) {
          await page.navigate(knownTaskUrl!);
          await page
            .waitFor("document.body && document.body.innerText.length > 200", 8000)
            .catch(() => undefined);
          await new Promise((r) => setTimeout(r, 800));
        }
      } else {
        await this.clickMode(site, page, mode);
        if (fresh) await new Promise((r) => setTimeout(r, 600));
      }
    } else {
      await this.clickNewChatIfNeeded(site, page, fresh);
    }

    const input = await this.findInput(
      site,
      page,
      mode === "cloud" ? site.cloudInputSelectors : undefined,
    );
    if (!input) throw new Error(`${site.label} 找不到输入框`);

    const baseline = await this.readReplies(site, page);
    await page.humanType(input.selector, opts.prompt, true);
    await new Promise((r) => setTimeout(r, 200 + Math.round(Math.random() * 600)));

    if (!(await this.clickSend(site, page)))
      await page.pressEnter(200 + Math.round(Math.random() * 600));

    const timeoutMs = mode === "cloud" ? 900_000 : intent === "image" ? 600_000 : 180_000;
    const deadline = Date.now() + timeoutMs;
    let last = "";
    let stable = 0;
    let imageLoaded = false;
    let replies = baseline;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, mode === "cloud" ? 2_500 : 700));
      if (mode === "chat" && intent === "image") {
        await page.bringToFront();
        await page
          .evaluate<string>(
            `(() => { const b = [...document.querySelectorAll('[data-testid="message_image_content"]')].filter((e) => e.offsetParent).pop(); if (b) { b.scrollIntoView({ block: "center" }); return b.getAttribute("data-finished") || ""; } return ""; })()`,
          )
          .catch(() => undefined);
        await new Promise((r) => setTimeout(r, 900));
      }
      const inspected = await page.evaluate<{
        captcha: boolean;
        cloudDone: boolean;
        cloudWorking: boolean;
      }>(`
        (() => { const c = ${selectorsJson(site)}; const body = (document.body?.innerText || "").slice(0, 4000);
          return { captcha: c.captcha.some((h) => body.includes(h)),
            cloudDone: /已完成|任务完成|工作完成|已结束/.test(body),
            cloudWorking: /正在工作中|执行中|处理中/.test(body) }; })()
      `);
      if (inspected.captcha) {
        const shot = await page.screenshot().catch(() => "");
        await this.waitForHuman(site.id, shot);
        continue;
      }
      const alertNow = await page.evaluate<string>(
        String.raw`(() => { const nodes = [...document.querySelectorAll('[role="alert"], [class*="toast"], [class*="Toast"], [class*="notification"], [class*="tip"]')].filter((e) => e.offsetParent); return nodes.map((e) => e.innerText || "").join("\n").slice(-1200); })()`,
      );
      if (/额度紧张|额度不足|开通豆包订阅|请求过于频繁|触发限流/.test(alertNow)) {
        throw new Error(`${site.label} 额度不足/触发限流，未生成回复；请稍后再试`);
      }
      if (mode === "cloud") {
        if (inspected.cloudDone && !inspected.cloudWorking) break;
        continue;
      }
      replies = await this.readReplies(site, page);
      const lastBaseline = baseline.texts[baseline.texts.length - 1];
      const start =
        lastBaseline === "[图片]"
          ? baseline.texts.length
          : lastBaseline
            ? replies.texts.lastIndexOf(lastBaseline) + 1
            : 0;
      const freshReplies = replies.texts.slice(start);
      const imageReply = replies.lastImage && replies.count > baseline.count;
      const candidate = imageReply
        ? "[图片]"
        : (freshReplies.filter((t) => t.trim() && t.trim() !== opts.prompt.trim()).slice(-1)[0] ??
          "");
      const expectedFiles = opts.expectFiles ?? 0;
      const enoughFiles = expectedFiles <= 0 || replies.codeBlocks.length >= expectedFiles;
      if (expectedFiles > 1 && !enoughFiles) {
        last = candidate;
        stable = 0;
        continue;
      }
      if (candidate && candidate === last) stable++;
      else {
        last = candidate;
        stable = 0;
      }
      if (candidate === "[图片]" && imageLoaded) stable = 2;
      if (last && stable >= 2) break;
      imageLoaded = candidate === "[图片]";
    }
    if (mode === "cloud") {
      const body = await page.evaluate<string>("(document.body?.innerText || '').slice(0, 4000)");
      if (/正在工作中|执行中|处理中/.test(body) && !/已完成|任务完成|工作完成|已结束/.test(body)) {
        throw new Error(`${site.label} 云任务仍在执行，已超时等待；请稍后在工作台查看结果`);
      }
      last = body.trim().slice(-800);
    }
    if (!last) throw new Error(`${site.label} 等待回复超时（${Math.round(timeoutMs / 1000)}s）`);
    if (last === "[图片]") await new Promise((r) => setTimeout(r, 1200));
    const files = await this.readFiles(page, site);
    if (mode === "cloud") {
      try {
        this.taskUrls.set(decision.taskKey, await page.evaluate<string>("location.href"));
      } catch {
        /* non-fatal */
      }
    }
    const result = {
      site: site.id,
      mode,
      taskKey: decision.taskKey,
      text: last,
      files,
      codeBlocks: replies.codeBlocks.slice(baseline.codeBlocks.length),
      elapsedMs: Date.now() - started,
    };
    this.setState(site.id, "logged_in", `收到回复 · ${files.length} 个文件`, { lastReply: last });
    return result;
  }

  private async findInput(
    site: WebAiSite,
    page: CdpPage,
    extra?: string[],
  ): Promise<{ selector: string } | null> {
    for (const selector of [...(extra ?? []), ...site.inputSelectors]) {
      const ok = await page.evaluate<boolean>(
        `(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.offsetParent !== null; })()`,
      );
      if (ok) return { selector };
    }
    return null;
  }

  private async clickSend(site: WebAiSite, page: CdpPage): Promise<boolean> {
    for (const selector of site.sendSelectors) {
      try {
        await page.humanClickSelector(selector);
        return true;
      } catch {
        /* next */
      }
    }
    return false;
  }

  private async readReplies(
    site: WebAiSite,
    page: CdpPage,
  ): Promise<{ texts: string[]; count: number; lastImage: boolean; codeBlocks: WebAiCodeBlock[] }> {
    const res = await page.evaluate<{
      texts: string[];
      count: number;
      lastImage: boolean;
      codeBlocks: WebAiCodeBlock[];
    }>(String.raw`
      (() => { const selectors = ${JSON.stringify(site.replySelectors)}; const out = []; const seen = new Set();
        const bad = /^(免费|今天\s|昨天\s|推荐问题|复制|重新生成|分享|点赞|踩|更多|收起|展开)$/;
        for (const s of selectors) { for (const el of Array.from(document.querySelectorAll(s))) {
          if (!el.offsetParent) continue;
          if (el.tagName === 'TEXTAREA' || el.getAttribute('contenteditable') === 'true') continue;
          const t = (el.innerText || '').trim(); if (!t || seen.has(t)) continue;
          const lines = t.split('\n').map((x) => x.trim()).filter(Boolean);
          if (lines.every((x) => bad.test(x) || /^今天\s/.test(x))) continue;
          seen.add(t); out.push(t); }
          if (out.length > 0) break; }
        const codeBlocks = [];
        let pendingName = null;
        for (const pre of Array.from(document.querySelectorAll('pre')).filter((e) => e.offsetParent)) {
          const codeEl = pre.querySelector('code') || pre;
          const code = (codeEl.textContent || '').replace(/\r\n/g, '\n');
          if (!code.trim()) continue;
          const lang = Array.from(pre.classList).find((c) => c.startsWith('language-'))?.slice(9) || '';
          if (lang === 'plaintext' && /^[\w.-]+\.(html|css|js|mjs|json|md|txt)\s*$/i.test(code.trim())) { pendingName = code.trim(); continue; }
          codeBlocks.push({ name: pendingName || undefined, lang, code });
          pendingName = null;
        }
        const nodes = Array.from(document.querySelectorAll('[data-testid="receive_message"]')).filter((e) => e.offsetParent);
        const last = nodes[nodes.length - 1];
        let lastImage = false;
        if (last) {
          const boxes = Array.from(last.querySelectorAll('[data-testid="message_image_content"], [data-testid*="image_content"]')).filter((e) => e.offsetParent);
          const done = boxes.some((b) => b.getAttribute('data-finished') !== 'false');
          const imgs = Array.from(last.querySelectorAll('img')).filter((i) => i.offsetParent && (i.naturalWidth > 200 || i.naturalHeight > 200) && /^(https?:|blob:|data:image)/i.test(i.src || ''));
          if ((boxes.length && done) || imgs.length) { lastImage = true; out.push('[图片]'); }
        }
        return { texts: out.slice(-80), count: nodes.length, lastImage, codeBlocks: codeBlocks.slice(-24) }; })()
    `);
    return res;
  }

  private async readFiles(page: CdpPage, site: WebAiSite): Promise<string[]> {
    return page.evaluate<string[]>(String.raw`
      (() => { const hints = ['/download', '.zip', '.docx', '.pdf', '.xlsx', '.pptx', '.txt', '.md', '.csv', '.tar.gz'];
        const selectors = ${JSON.stringify(site.replySelectors)};
        let root = null;
        for (const s of selectors) { const nodes = Array.from(document.querySelectorAll(s)).filter((e) => e.offsetParent);
          if (nodes.length) { const last = nodes[nodes.length - 1];
            root = last.closest('[data-testid="receive_message"], [data-testid*="message"], [class*="message"], [class*="conv"]') || last; break; } }
        if (!root) {
          const nodes = Array.from(document.querySelectorAll('[data-testid="receive_message"]')).filter((e) => e.offsetParent);
          root = nodes[nodes.length - 1] || null;
        }
        if (!root) return [];
        const out = [];
        for (const a of Array.from(root.querySelectorAll('a[href]'))) {
          const href = a.href || ''; if (!href) continue; if (!hints.some((h) => href.includes(h))) continue;
          if (!out.includes(href)) out.push(href); }
        for (const img of Array.from(root.querySelectorAll('img'))) {
          const src = img.src || ''; if (!src || /svg/i.test(src)) continue;
          if (!img.closest('[data-testid="message_image_content"]') && img.naturalWidth < 120 && img.naturalHeight < 120) continue;
          if (!/^(https?:|blob:)/i.test(src) && !/\.(png|jpg|jpeg|webp)(\?|$)/i.test(src)) continue;
          if (!out.includes(src)) out.push(src); }
        return out.slice(0, 8); })()
    `);
  }

  close(): void {
    for (const t of this.pollTimers.values()) clearInterval(t);
    this.pollTimers.clear();
    for (const w of this.humanWaiters.values()) {
      clearTimeout(w.timer);
      w.reject(new Error("webai manager closed"));
    }
    this.humanWaiters.clear();
    this.taskUrls.clear();
    this.chrome.close();
  }
}
