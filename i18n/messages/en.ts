import type { MessageKey } from "./zh-CN";

// 英文文案。缺 key 时回落到中文（见 i18n/provider.tsx），不会显示成裸 key。
export const en: Record<MessageKey, string> = {
  "nav.features": "Features",
  "nav.ai": "AI",
  "nav.pricing": "Pricing",
  "nav.community": "Community",
  "nav.faq": "FAQ",
  "common.login": "Log in",
  "common.signup": "Sign up",
  "common.search": "Search themes…",
  "common.getStarted": "Get started",
};
