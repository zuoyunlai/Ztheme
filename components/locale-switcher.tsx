"use client";

import { LOCALE_COOKIE, LOCALES, type Locale } from "@/i18n/config";
import { useLocale } from "@/i18n/provider";

/**
 * 语言切换（当前只在开发环境显示）。
 *
 * 为什么用 cookie 而不是路由前缀：不动 URL 结构，已有分享链接/书签全部有效；
 * 代价是同一 URL 会有两种语言的内容，SEO 需要 hreflang（等英文覆盖度上来再做）。
 */
export function LocaleSwitcher() {
  const locale = useLocale();

  const handleChange = (next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    window.location.reload();
  };

  return (
    <select
      aria-label="切换语言"
      value={locale}
      onChange={(event) => handleChange(event.target.value as Locale)}
      className="border-input bg-background h-8 cursor-pointer rounded-full border px-2 text-xs"
    >
      {LOCALES.map((item) => (
        <option key={item} value={item}>
          {item === "zh-CN" ? "中文" : "EN"}
        </option>
      ))}
    </select>
  );
}
