import { appendFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { type ClickPlan, planHumanClick } from "./human.js";
import { type WebAiSite, siteForHost } from "./sites.js";

interface CdpTarget {
  id: string;
  type: string;
  url: string;
  webSocketDebuggerUrl?: string;
}
export interface ClickLogEntry {
  site: string;
  selector: string;
  label?: string;
  x: number;
  y: number;
  jitterX: number;
  jitterY: number;
  pressDelayMs: number;
  trusted: boolean;
  at: string;
}
const CLICK_LOG = join(homedir(), ".reasonix", "webai-clicks.log");

export function logClick(entry: ClickLogEntry): void {
  try {
    mkdirSync(join(homedir(), ".reasonix"), { recursive: true });
    appendFileSync(CLICK_LOG, `${JSON.stringify(entry)}\n`, "utf8");
  } catch {
    /* logging must never break a click */
  }
}

export class CdpPage {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void }
  >();
  constructor(
    readonly wsUrl: string,
    readonly siteId = "unknown",
  ) {}

  async connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl, { perMessageDeflate: false });
      this.ws = ws;
      ws.on("open", () => resolve());
      ws.on("error", (err) => reject(err));
      ws.on("close", () => {
        for (const p of this.pending.values()) p.reject(new Error("CDP connection closed"));
        this.pending.clear();
      });
      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as {
            id?: number;
            result?: unknown;
            error?: { message?: string };
          };
          if (!msg.id) return;
          const p = this.pending.get(msg.id);
          if (!p) return;
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(msg.error.message ?? "CDP error"));
          else p.resolve(msg.result);
        } catch {
          /* ignore malformed frames */
        }
      });
    });
  }

  async close(): Promise<void> {
    this.ws?.close();
    this.ws = null;
  }

  send<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN)
      return Promise.reject(new Error("CDP not connected"));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      ws.send(JSON.stringify({ id, method, params }), (err) => {
        if (err) {
          this.pending.delete(id);
          reject(err);
        }
      });
    });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const res = await this.send<{
      result?: { value?: T };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails)
      throw new Error(
        res.exceptionDetails.exception?.description ??
          res.exceptionDetails.text ??
          "page evaluate failed",
      );
    return res.result?.value as T;
  }

  async screenshot(): Promise<string> {
    const res = await this.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    return res.data;
  }

  async bringToFront(): Promise<void> {
    await this.send("Page.bringToFront").catch(() => undefined);
  }

  async navigate(url: string): Promise<void> {
    await this.send("Page.navigate", { url });
    await this.waitFor("document.readyState === 'complete'", 15_000).catch(() => undefined);
  }

  async waitFor(expression: string, timeoutMs = 10_000, intervalMs = 250): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.evaluate<boolean>(expression)) return;
      } catch {
        /* navigating */
      }
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error(`waitFor timeout: ${expression.slice(0, 80)}`);
  }

  async humanClickSelector(selector: string, label?: string): Promise<ClickLogEntry> {
    const rect = await this.evaluate<{ x: number; y: number; w: number; h: number } | null>(`
      (() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
        el.scrollIntoView({ block: "center", inline: "center" });
        const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()
    `);
    if (!rect) throw new Error(`element not found: ${selector}`);
    return this.clickRect(rect, selector, label);
  }

  async humanClickText(text: string): Promise<ClickLogEntry> {
    const rect = await this.evaluate<{ x: number; y: number; w: number; h: number } | null>(`
      (() => { const nodes = Array.from(document.querySelectorAll('button, [role=button], a, span, div'));
        const el = nodes.find((n) => (n.innerText || "").trim() === ${JSON.stringify(text)} && n.offsetParent !== null);
        if (!el) return null; el.scrollIntoView({ block: "center", inline: "center" });
        const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()
    `);
    if (!rect) throw new Error(`clickable text not found: ${text}`);
    return this.clickRect(rect, `text:${text}`, text);
  }

  private async clickRect(
    rect: { x: number; y: number; w: number; h: number },
    selector: string,
    label?: string,
  ): Promise<ClickLogEntry> {
    const plan: ClickPlan = planHumanClick(
      rect.x + rect.w / 2,
      rect.y + rect.h / 2,
      rect.w,
      rect.h,
    );
    const target = plan.points[plan.points.length - 1]!;
    for (const p of plan.points) {
      await this.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: p.x,
        y: p.y,
        button: "none",
      });
      await new Promise((r) => setTimeout(r, 12 + Math.round(Math.random() * 18)));
    }
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x: target.x,
      y: target.y,
      button: "left",
      clickCount: 1,
    });
    await new Promise((r) => setTimeout(r, plan.pressDelayMs));
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: target.x,
      y: target.y,
      button: "left",
      clickCount: 1,
    });
    const entry: ClickLogEntry = {
      site: this.siteId,
      selector,
      label,
      x: target.x,
      y: target.y,
      jitterX: target.x - Math.round(rect.x + rect.w / 2),
      jitterY: target.y - Math.round(rect.y + rect.h / 2),
      pressDelayMs: plan.pressDelayMs,
      trusted: true,
      at: new Date().toISOString(),
    };
    logClick(entry);
    return entry;
  }

  async humanType(selector: string, text: string, perCharMs = false): Promise<void> {
    await this.humanClickSelector(selector);
    await this.evaluate(`
      (() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return; el.focus();
        if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
          const setter = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set;
          setter.call(el, ''); el.dispatchEvent(new Event('input', { bubbles: true })); } })()
    `);
    if (!perCharMs) {
      await this.send("Input.insertText", { text });
      return;
    }
    for (const ch of text) {
      await this.send("Input.insertText", { text: ch });
      await new Promise((r) => setTimeout(r, 30 + Math.round(Math.random() * 60)));
    }
  }

  async pressEnter(delayMs: number): Promise<void> {
    await new Promise((r) => setTimeout(r, delayMs));
    await this.send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
    });
    await this.send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
    });
  }
}

export class ChromeSession {
  private pages = new Map<string, CdpPage>();
  constructor(readonly port = 9222) {}

  async available(): Promise<boolean> {
    try {
      return (await fetch(`http://127.0.0.1:${this.port}/json/version`)).ok;
    } catch {
      return false;
    }
  }

  async list(): Promise<CdpTarget[]> {
    const r = await fetch(`http://127.0.0.1:${this.port}/json/list`);
    if (!r.ok) throw new Error(`Chrome list failed: ${r.status}`);
    return (await r.json()) as CdpTarget[];
  }

  async newPage(url: string, siteId = "fixture"): Promise<CdpPage> {
    const created = await this.create(url);
    if (!created.webSocketDebuggerUrl) throw new Error("Chrome new tab has no debugger url");
    const page = await this.connectPage(created.webSocketDebuggerUrl, siteId);
    await page.waitFor(
      "document.readyState === 'complete' || (document.body && document.body.innerText.length > 0)",
      8000,
    );
    await page.waitFor(`location.href !== 'about:blank'`, 12_000).catch(() => undefined);
    return page;
  }

  async pageFor(site: WebAiSite): Promise<CdpPage> {
    const existing = await this.list();
    const match = existing.find((t) => {
      if (t.type !== "page" || !t.webSocketDebuggerUrl) return false;
      try {
        return site.hosts.some((h) => new URL(t.url).hostname.endsWith(h));
      } catch {
        return false;
      }
    });
    if (match?.webSocketDebuggerUrl) return this.connectPage(match.webSocketDebuggerUrl, site.id);
    return this.newPage(site.homeUrl, site.id);
  }

  private async connectPage(wsUrl: string, siteId: string): Promise<CdpPage> {
    const key = `${siteId}:${wsUrl}`;
    const existing = this.pages.get(key);
    if (existing) return existing;
    const page = new CdpPage(wsUrl, siteId);
    await page.connect();
    this.pages.set(key, page);
    return page;
  }

  private async create(url: string): Promise<CdpTarget> {
    const r = await fetch(`http://127.0.0.1:${this.port}/json/new?${encodeURIComponent(url)}`, {
      method: "PUT",
    });
    if (!r.ok) throw new Error(`Chrome new tab failed: ${r.status}`);
    return (await r.json()) as CdpTarget;
  }

  close(): void {
    for (const p of this.pages.values()) void p.close();
    this.pages.clear();
  }
}

export function siteFromPageUrl(url: string): WebAiSite | undefined {
  try {
    return siteForHost(new URL(url).hostname);
  } catch {
    return undefined;
  }
}
