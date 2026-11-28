/** 网页 AI 站点适配表；选择器是启发式的，站点改版只改这里。 */
export interface WebAiSite {
  id: string;
  label: string;
  hosts: string[];
  loginUrl: string;
  homeUrl: string;
  inputSelectors: string[];
  sendSelectors: string[];
  replySelectors: string[];
  qrSelectors: string[];
  newChatSelectors: string[];
  newChatLabels: string[];
  cloudEntryLabels: string[];
  loginButtonLabels: string[];
  cloudInputSelectors?: string[];
  supportsCloud?: boolean;
  captchaHints: string[];
}

export const WEB_AI_SITES: readonly WebAiSite[] = [
  {
    id: "doubao",
    label: "豆包",
    hosts: ["doubao.com"],
    loginUrl: "https://www.doubao.com/chat/",
    homeUrl: "https://www.doubao.com/chat/",
    inputSelectors: [
      ".ProseMirror",
      'textarea[data-testid*="input"]',
      'div[contenteditable="true"]',
      "textarea",
    ],
    sendSelectors: [
      'button[aria-label*="发送"]',
      'button[data-testid*="send"]',
      '[class*="send-btn"]',
      'button[class*="send"]',
      'div[class*="sendMessage"]',
    ],
    replySelectors: [
      '[data-testid="receive_message"] [data-testid="message_text_content"]',
      '[data-testid="receive_message"]',
    ],
    qrSelectors: ['[class*="qrcode"]', '[class*="qr-code"]', 'img[src*="qr"]'],
    newChatSelectors: [
      '[data-testid*="new-chat"]',
      '[data-testid*="newChat"]',
      '[class*="new-chat"]',
    ],
    newChatLabels: ["新对话", "新建对话", "新会话", "发起新对话"],
    cloudEntryLabels: ["新工作任务", "工作任务"],
    cloudInputSelectors: ["div.tiptap.ProseMirror", "textarea.textarea-YelHeN"],
    supportsCloud: true,
    loginButtonLabels: ["登录", "扫码登录"],
    captchaHints: ["请完成验证", "安全验证", "人机验证", "拖动滑块", "验证码", "为了你的账号安全"],
  },
  {
    id: "kimi",
    label: "Kimi",
    hosts: ["kimi.com", "kimi.moonshot.cn"],
    loginUrl: "https://www.kimi.com/",
    homeUrl: "https://www.kimi.com/",
    inputSelectors: [".chat-input-editor", "[contenteditable='true']", "textarea"],
    sendSelectors: ['button[class*="send"]', 'button[type="submit"]', 'button[aria-label*="发送"]'],
    replySelectors: ['[class*="segment"]', '[class*="chat-item"]', '[data-testid*="message"]'],
    qrSelectors: ['[class*="qrcode"]', 'img[src*="qr"]'],
    newChatSelectors: ['[class*="new-chat"]', '[data-testid*="new"]'],
    newChatLabels: ["新建会话", "新对话", "新会话"],
    cloudEntryLabels: [],
    loginButtonLabels: ["登录", "扫码登录"],
    captchaHints: ["请完成验证", "安全验证", "人机验证", "拖动滑块", "验证码错误"],
  },
  {
    id: "qwen",
    label: "千问",
    hosts: ["tongyi.aliyun.com", "tongyi.com", "qianwen.com"],
    loginUrl: "https://www.tongyi.com/",
    homeUrl: "https://www.tongyi.com/",
    inputSelectors: ["div[contenteditable='true']", ".chat-input-editor", "textarea"],
    sendSelectors: ['button[class*="send"]', 'button[type="submit"]', 'button[aria-label*="发送"]'],
    replySelectors: ['[class*="message"]', '[data-testid*="message"]', '[class*="bubble"]'],
    qrSelectors: ['[class*="qrcode"]', 'img[src*="qr"]'],
    newChatSelectors: ['[class*="new-chat"]', '[data-testid*="new"]'],
    newChatLabels: ["新建对话", "新对话"],
    cloudEntryLabels: [],
    loginButtonLabels: ["登录", "立即登录"],
    captchaHints: ["请完成验证", "安全验证", "人机验证", "拖动滑块", "验证码错误"],
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    hosts: ["chat.deepseek.com", "deepseek.com"],
    loginUrl: "https://chat.deepseek.com/",
    homeUrl: "https://chat.deepseek.com/",
    inputSelectors: ["textarea", "div[contenteditable='true']"],
    sendSelectors: [
      '[class*="ds-button--primary"]',
      'button[aria-label*="发送"]',
      'div[class*="send"]',
    ],
    replySelectors: [".ds-message", ".ds-assistant-message-main-content", ".ds-markdown"],
    qrSelectors: ['[class*="qrcode"]', 'img[src*="qr"]'],
    newChatSelectors: ['[class*="new-chat"]', '[data-testid*="new"]'],
    newChatLabels: ["新建对话", "开启新对话", "新对话"],
    cloudEntryLabels: [],
    loginButtonLabels: ["微信扫码登录", "扫码登录"],
    captchaHints: ["请完成验证", "安全验证", "人机验证", "拖动滑块", "验证码错误"],
  },
  {
    id: "glm",
    label: "智谱 GLM",
    hosts: ["chatglm.cn", "chatglm.com", "z.ai"],
    loginUrl: "https://chatglm.cn/main/alltoolsdetail",
    homeUrl: "https://chatglm.cn/main/alltoolsdetail",
    inputSelectors: ["textarea.el-textarea__inner", "textarea", "[contenteditable='true']"],
    sendSelectors: ['button[class*="send"]', 'button[aria-label*="发送"]', 'button[type="submit"]'],
    replySelectors: ['[class*="message"]', '[class*="chat-item"]', '[class*="answer"]'],
    qrSelectors: ['[class*="qrcode"]', 'img[src*="qr"]'],
    newChatSelectors: ['[class*="new-chat"]', '[data-testid*="new"]'],
    newChatLabels: ["新建对话", "新对话"],
    cloudEntryLabels: [],
    loginButtonLabels: ["登录", "扫码登录"],
    captchaHints: ["请完成验证", "安全验证", "人机验证", "拖动滑块", "验证码错误"],
  },
  {
    id: "yuanbao",
    label: "腾讯元宝",
    hosts: ["yuanbao.tencent.com"],
    loginUrl: "https://yuanbao.tencent.com/chat",
    homeUrl: "https://yuanbao.tencent.com/chat",
    inputSelectors: [".ql-editor", "[contenteditable='true']", "textarea"],
    sendSelectors: [
      '[class*="SendButton"]',
      '[class*="sendButton"]',
      'button[aria-label*="发送"]',
      '[class*="send-btn"]',
    ],
    replySelectors: [
      ".agent-chat__conv--ai__speech_show",
      ".hyc-common-markdown",
      '[class*="agent-chat__conv--ai"]',
    ],
    qrSelectors: ['[class*="qrcode"]', 'img[src*="qr"]'],
    newChatSelectors: ['[class*="new-chat"]', '[data-testid*="new"]'],
    newChatLabels: ["新建对话", "新对话"],
    cloudEntryLabels: [],
    loginButtonLabels: ["登录", "扫码登录"],
    captchaHints: ["请完成验证", "安全验证", "人机验证", "拖动滑块", "验证码错误"],
  },
];

export const WEB_AI_SITE_IDS = WEB_AI_SITES.map((s) => s.id);
export const WEB_AI_LABELS = Object.fromEntries(WEB_AI_SITES.map((s) => [s.id, s.label]));

export function getSite(id: string): WebAiSite | undefined {
  return WEB_AI_SITES.find((s) => s.id === id);
}

export function siteForHost(hostname: string): WebAiSite | undefined {
  return WEB_AI_SITES.find((s) =>
    s.hosts.some((h) => hostname === h || hostname.endsWith(`.${h}`)),
  );
}
