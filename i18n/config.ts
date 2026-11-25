export const LOCALES = ["zh-CN", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "zh-CN";

/** 语言选择用 cookie 保存：不改路由结构，老链接与分享链接都不受影响。 */
export const LOCALE_COOKIE = "ztheme-locale";

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALES as readonly string[]).includes(value);
}
