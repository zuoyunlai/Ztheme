"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  type Locale,
} from "./config";
import { MESSAGES } from "./messages";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

function readLocaleCookie(): Locale {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const prefix = `${LOCALE_COOKIE}=`;
  const found = document.cookie
    .split("; ")
    .find((row) => row.startsWith(prefix));
  const value = found?.slice(prefix.length);
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/**
 * 语言只在客户端初始化：根布局不再读 cookie，营销页/法务页才能静态化。
 * 首屏先用默认语言渲染（与 SSR 一致，不会 hydration mismatch），挂载后再切到
 * cookie 里的语言；语言切换器本身会 reload，所以不需要跨标签同步。
 */
export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    const next = readLocaleCookie();
    if (next !== DEFAULT_LOCALE) setLocale(next);
  }, []);

  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/**
 * 取文案函数。缺 key 时依次回落：当前语言 → 默认语言（中文）→ key 本身。
 * 不做插值：本项目文案几乎都是短语，需要带变量时直接拼接更直观。
 */
export function useT() {
  const locale = useLocale();
  return useMemo(() => {
    return (key: string): string =>
      MESSAGES[locale]?.[key] ?? MESSAGES[DEFAULT_LOCALE][key] ?? key;
  }, [locale]);
}
