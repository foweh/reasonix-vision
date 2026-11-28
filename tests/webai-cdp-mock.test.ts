import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ChromeSession } from "../src/webai/cdp.js";
import { WebAiManager } from "../src/webai/session.js";
import type { WebAiSite } from "../src/webai/sites.js";

const hasChrome = await fetch("http://127.0.0.1:9222/json/version")
  .then((r) => r.ok)
  .catch(() => false);
const fixture = `file://${resolve("tests/fixtures/webai-mock.html")}`;

describe.skipIf(!hasChrome)("webai CDP mock E2E", () => {
  it("真实点击 isTrusted + 输入 + 回复", async () => {
    const chrome = new ChromeSession(9222);
    const page = await chrome.newPage(fixture);
    await page.humanType("#input", "你好网页 AI", false);
    await page.humanClickSelector("#send");
    await page.waitFor("document.querySelectorAll('.assistant').length > 0", 5000);
    expect(await page.evaluate<string>("document.querySelector('.assistant').innerText")).toContain(
      "MOCK REPLY: 你好网页 AI",
    );
    expect(await page.evaluate<boolean>("window.__sendTrusted === true")).toBe(true);
    chrome.close();
  });
  it("生图消息识别为 [图片] 并抽出图片地址", async () => {
    const manager = new WebAiManager(() => undefined, 9222);
    const site: WebAiSite = {
      id: "fixture-image",
      label: "FixtureImage",
      hosts: [],
      loginUrl: `${fixture}?state=image_ready`,
      homeUrl: `${fixture}?state=image_ready`,
      inputSelectors: ["#input"],
      sendSelectors: ["#send"],
      replySelectors: ['[data-testid="receive_message"]', ".message"],
      qrSelectors: ["#qr"],
      newChatSelectors: [],
      newChatLabels: [],
      cloudEntryLabels: [],
      captchaHints: ["请完成验证"],
    };
    const chrome = new ChromeSession(9222);
    const page = await chrome.newPage(`${fixture}?state=image_ready`);
    const readReplies = (
      manager as unknown as {
        readReplies: (s: WebAiSite, p: unknown) => Promise<{ texts: string[] }>;
      }
    ).readReplies.bind(manager);
    const readFiles = (
      manager as unknown as { readFiles: (p: unknown, s: WebAiSite) => Promise<string[]> }
    ).readFiles.bind(manager);
    expect((await readReplies(site, page)).texts).toContain("[图片]");
    expect((await readFiles(page, site)).some((u) => u.includes("red.png"))).toBe(true);
    chrome.close();
  });
  it("验证码截图与二维码状态", async () => {
    const manager = new WebAiManager(() => undefined, 9222);
    const site: WebAiSite = {
      id: "fixture",
      label: "Fixture",
      hosts: [],
      loginUrl: fixture,
      homeUrl: fixture,
      inputSelectors: ["#input"],
      sendSelectors: ["#send"],
      replySelectors: [".message"],
      qrSelectors: ["#qr"],
      newChatSelectors: [],
      newChatLabels: [],
      cloudEntryLabels: [],
      captchaHints: ["请完成验证"],
    };
    const chrome = new ChromeSession(9222);
    const captchaPage = await chrome.newPage(`${fixture}?state=captcha`);
    const cs = await manager.inspect(site, captchaPage);
    expect(cs.status).toBe("needs_human");
    expect(cs.screenshot?.length).toBeGreaterThan(100);
    await captchaPage.humanClickSelector("#captcha-done");
    expect(await captchaPage.evaluate<boolean>("window.__captchaTrusted === true")).toBe(true);
    const qrPage = await chrome.newPage(`${fixture}?state=qr`);
    expect((await manager.inspect(site, qrPage)).status).toBe("waiting_scan");
    chrome.close();
  });
});
