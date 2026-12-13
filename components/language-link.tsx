"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { alternateLocalePath, type SiteLocale } from "@/lib/locale-routes";

interface LanguageLinkProps {
  target: SiteLocale;
  label: string;
  className?: string;
}

/** 保留当前路径的语言切换链接（镜像页可来回跳，独有页回落首页）。 */
export function LanguageLink({ target, label, className }: LanguageLinkProps) {
  const pathname = usePathname() ?? "/";

  return (
    <Link
      href={alternateLocalePath(pathname, target)}
      hrefLang={target}
      lang={target}
      className={className}
    >
      {label}
    </Link>
  );
}
