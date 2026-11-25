// 中文文案（默认语言，也是 key 的真源）。
// 新增文案：先在这里加 key，再在 en.ts 补英文——key 的类型由本文件推导。
export const zhCN = {
  "nav.features": "功能",
  "nav.ai": "AI",
  "nav.pricing": "定价",
  "nav.community": "社区",
  "nav.faq": "常见问题",
  "common.login": "登录",
  "common.signup": "注册",
  "common.search": "搜索主题…",
  "common.getStarted": "立即体验",
} as const;

export type MessageKey = keyof typeof zhCN;
