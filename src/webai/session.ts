import { ChromeSession, type CdpPage } from "./cdp.js";
import { type WebAiMode, routeTask, type WebAiIntent } from "./router.js";
import { type WebAiSite, getSite } from "./sites.js";

export type WebAiStatus = "logged_out" | "waiting_scan" | "logged_in" | "needs_human" | "busy" | "error";
export interface WebAiState { site: string; status: WebAiStatus; detail: string; updatedAt: string; screenshot?: string; lastReply?: string; }
export interface WebAiSendResult { site: string; mode: WebAiMode; taskKey: string; text: string; files: string[]; elapsedMs: number; }

type EventSink = (ev: { type: "state"; state: WebAiState }) => void;
function now(): string { return new Date().toISOString(); }
function selectorsJson(site: WebAiSite): string {
  return JSON.stringify({ inputs: site.inputSelectors, sends: site.sendSelectors, replies: site.replySelectors, qr: site.qrSelectors, newChat: site.newChatSelectors, captcha: site.captchaHints });
}

export class WebAiManager {
  readonly chrome: ChromeSession;
  private states = new Map<string, WebAiState>();
  private humanWaiters = new Map<string, { resolve: () => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private pollTimers = new Map<string, NodeJS.Timeout>();

  constructor(private readonly emit: EventSink, port = 9222) { this.chrome = new ChromeSession(port); }

  state(siteId: string): WebAiState {
    return this.states.get(siteId) ?? { site: siteId, status: "logged_out", detail: "尚未检测；点登录开始", updatedAt: now() };
  }

  allStates(): WebAiState[] { return ["doubao", "kimi", "qwen", "deepseek", "glm", "yuanbao"].map((id) => this.state(id)); }

  private setState(site: string, status: WebAiStatus, detail: string, extra?: Partial<WebAiState>): WebAiState {
    const state: WebAiState = { site, status, detail, updatedAt: now(), ...extra };
    this.states.set(site, state);
    this.emit({ type: "state", state });
    return state;
  }

  async browserReady(): Promise<boolean> { return this.chrome.available(); }

  async page(siteId: string): Promise<{ site: WebAiSite; page: CdpPage }> {
    const site = getSite(siteId);
    if (!site) throw new Error(`unknown site: ${siteId}`);
    if (!(await this.chrome.available())) throw new Error("Chrome 未开调试端口 9222；请先启动带 --remote-debugging-port=9222 的 Chrome");
    return { site, page: await this.chrome.pageFor(site) };
  }

  async focus(siteId: string): Promise<void> {
    const { page } = await this.page(siteId);
    await page.bringToFront();
  }

  async login(siteId: string): Promise<WebAiState> {
    const { site, page } = await this.page(siteId);
    this.setState(siteId, "busy", "打开登录页…");
    await page.bringToFront();
    await page.navigate(site.loginUrl);
    await new Promise((r) => setTimeout(r, 1200));
    const state = await this.inspect(site, page);
    this.startLoginPoll(site, page);
    return state;
  }

  private startLoginPoll(site: WebAiSite, page: CdpPage): void {
    const old = this.pollTimers.get(site.id);
    if (old) clearInterval(old);
    const started = Date.now();
    const timer = setInterval(() => {
      void this.inspect(site, page).then((state) => {
        if (state.status === "logged_in" || state.status === "needs_human") { clearInterval(timer); this.pollTimers.delete(site.id); }
      });
      if (Date.now() - started > 180_000) { clearInterval(timer); this.pollTimers.delete(site.id); }
    }, 2000);
    timer.unref?.();
    this.pollTimers.set(site.id, timer);
  }

  async inspect(site: WebAiSite, page: CdpPage): Promise<WebAiState> {
    const res = await page.evaluate<{ captcha: boolean; qr: boolean; input: boolean; loginWords: boolean; body: string }>(`
      (() => {
        const c = ${selectorsJson(site)};
        const visible = (el) => !!el && el.offsetParent !== null;
        const body = (document.body?.innerText || "").slice(0, 3000);
        const captcha = c.captcha.some((h) => body.includes(h));
        const qr = c.qr.some((s) => visible(document.querySelector(s)));
        const input = c.inputs.some((s) => visible(document.querySelector(s)));
        const loginWords = /扫码登录|登录后|请登录|账号登录/.test(body);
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
    if (res.input && !/扫码登录|登录后|请登录/.test(res.body.slice(0, 200))) {
      this.setState(site.id, "logged_in", "已登录，可发送");
      return this.state(site.id);
    }
    if (res.loginWords) { this.setState(site.id, "logged_out", "未登录；默认走扫码"); return this.state(site.id); }
    this.setState(site.id, res.input ? "logged_in" : "logged_out", res.input ? "有输入框，可尝试发送" : "未检测到输入框");
    return this.state(site.id);
  }

  async waitForHuman(siteId: string, screenshot: string): Promise<void> {
    this.setState(siteId, "needs_human", "验证未完成，任务已暂停；完成后自动继续", { screenshot });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { this.humanWaiters.delete(siteId); reject(new Error("人机验证等待超时（10 分钟）；任务保留，可重新发起")); }, 600_000);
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

  private async clickNewChatIfNeeded(site: WebAiSite, page: CdpPage, fresh: boolean): Promise<void> {
    if (!fresh) return;
    for (const sel of site.newChatSelectors) {
      try { await page.humanClickSelector(sel); await new Promise((r) => setTimeout(r, 400)); return; } catch { /* next */ }
    }
    for (const label of site.newChatLabels) {
      try { await page.humanClickText(label); await new Promise((r) => setTimeout(r, 400)); return; } catch { /* next */ }
    }
    await page.navigate(site.homeUrl);
  }

  private async clickMode(site: WebAiSite, page: CdpPage, mode: WebAiMode): Promise<void> {
    if (mode !== "cloud") return;
    for (const label of site.cloudEntryLabels) {
      try { await page.humanClickText(label); await new Promise((r) => setTimeout(r, 800)); return; } catch { /* next */ }
    }
    throw new Error(`${site.label} 找不到云电脑入口`);
  }

  async send(opts: { site: string; prompt: string; intent?: WebAiIntent; taskName?: string; fresh?: boolean; mode?: WebAiMode }): Promise<WebAiSendResult> {
    const { site, page } = await this.page(opts.site);
    const intent = opts.intent ?? "other";
    const decision = routeTask(site.id, intent, opts.taskName ?? opts.prompt.slice(0, 30));
    const mode = opts.mode ?? decision.mode;
    const fresh = opts.fresh ?? decision.fresh;
    const started = Date.now();
    this.setState(site.id, "busy", `发送中 · ${mode === "cloud" ? "云电脑" : "对话"}${fresh ? " · 新会话" : ""}`);

    await this.inspect(site, page);
    if (this.state(site.id).status === "needs_human") await this.waitForHuman(site.id, this.state(site.id).screenshot ?? "");

    await this.clickNewChatIfNeeded(site, page, fresh);
    await this.clickMode(site, page, mode);

    const input = await this.findInput(site, page);
    if (!input) throw new Error(`${site.label} 找不到输入框`);

    const baseline = await this.readReplies(site, page);
    await page.humanType(input.selector, opts.prompt, true);
    await new Promise((r) => setTimeout(r, 200 + Math.round(Math.random() * 600)));

    if (!(await this.clickSend(site, page))) await page.pressEnter(200 + Math.round(Math.random() * 600));

    const timeoutMs = mode === "cloud" ? 600_000 : 180_000;
    const deadline = Date.now() + timeoutMs;
    let last = "";
    let stable = 0;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 700));
      const inspected = await page.evaluate<{ captcha: boolean }>(`
        (() => { const c = ${selectorsJson(site)}; const body = (document.body?.innerText || "").slice(0, 3000);
          return { captcha: c.captcha.some((h) => body.includes(h)) }; })()
      `);
      if (inspected.captcha) {
        const shot = await page.screenshot().catch(() => "");
        await this.waitForHuman(site.id, shot);
        continue;
      }
      const replies = await this.readReplies(site, page);
      const freshReplies = baseline.count === 0 ? replies.texts : replies.texts.slice(baseline.count);
      const candidate = freshReplies.filter((t) => t.trim() && t.trim() !== opts.prompt.trim()).slice(-1)[0] ?? "";
      if (candidate && candidate === last) stable++;
      else { last = candidate; stable = 0; }
      if (last && stable >= 2) break;
    }
    if (!last) throw new Error(`${site.label} 等待回复超时（${Math.round(timeoutMs / 1000)}s）`);
    const files = await this.readFiles(page);
    const result = { site: site.id, mode, taskKey: decision.taskKey, text: last, files, elapsedMs: Date.now() - started };
    this.setState(site.id, "logged_in", `收到回复 · ${files.length} 个文件`, { lastReply: last });
    return result;
  }

  private async findInput(site: WebAiSite, page: CdpPage): Promise<{ selector: string } | null> {
    for (const selector of site.inputSelectors) {
      const ok = await page.evaluate<boolean>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.offsetParent !== null; })()`);
      if (ok) return { selector };
    }
    return null;
  }

  private async clickSend(site: WebAiSite, page: CdpPage): Promise<boolean> {
    for (const selector of site.sendSelectors) {
      try { await page.humanClickSelector(selector); return true; } catch { /* next */ }
    }
    return false;
  }

  private async readReplies(site: WebAiSite, page: CdpPage): Promise<{ texts: string[]; count: number }> {
    const texts = await page.evaluate<string[]>(`
      (() => { const selectors = ${JSON.stringify(site.replySelectors)}; const out = []; const seen = new Set();
        for (const s of selectors) { for (const el of Array.from(document.querySelectorAll(s))) {
          if (!el.offsetParent) continue;
          if (el.tagName === 'TEXTAREA' || el.getAttribute('contenteditable') === 'true') continue;
          const t = (el.innerText || '').trim(); if (!t || seen.has(t)) continue; seen.add(t); out.push(t); }
          if (out.length >= 2) break; }
        return out.slice(-80); })()
    `);
    return { texts, count: texts.length };
  }

  private async readFiles(page: CdpPage): Promise<string[]> {
    return page.evaluate<string[]>(`
      (() => { const hints = ['/download', '.zip', '.docx', '.pdf', '.xlsx', '.pptx', '.txt', '.md', '.csv', '.tar.gz'];
        const out = []; for (const a of Array.from(document.querySelectorAll('a[href]'))) {
          const href = a.href || ''; if (!href) continue; if (!hints.some((h) => href.includes(h))) continue;
          if (!out.includes(href)) out.push(href); } return out.slice(0, 8); })()
    `);
  }

  close(): void {
    for (const t of this.pollTimers.values()) clearInterval(t);
    this.pollTimers.clear();
    for (const w of this.humanWaiters.values()) { clearTimeout(w.timer); w.reject(new Error("webai manager closed")); }
    this.humanWaiters.clear();
    this.chrome.close();
  }
}
