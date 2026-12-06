/**
 * 语言配置。
 *
 * 界面目前是中文单语（营销页与产品页统一中文）；这里保留 locale 只服务
 * AI 回复语言：用户消息判不出语言时，用 cookie 里的界面语言兜底。
 * 之前的 UI 切换器与 9 个 nav key 是半成品，已随界面收敛移除。
 */
export const LOCALES = ["zh-CN", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "zh-CN";

/** 语言选择用 cookie 保存：不改路由结构，老链接与分享链接都不受影响。 */
export const LOCALE_COOKIE = "ztheme-locale";

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}
