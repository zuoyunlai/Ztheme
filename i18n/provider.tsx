"use client";

import { createContext, useContext, useMemo } from "react";
import { DEFAULT_LOCALE, type Locale } from "./config";
import { MESSAGES } from "./messages";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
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
