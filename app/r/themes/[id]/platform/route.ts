import { NextResponse } from "next/server";

import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { themeToAndroidColors, themeToIosColors } from "@/utils/platform-export";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import type { ThemeStyles } from "@/types/theme";
import { legacyJsonError } from "@/lib/error-response";

/**
 * GET /r/themes/<slug>/platform?target=ios|android|android-night
 *
 * 平台落地代码导出（SwiftUI / Android XML）。和 /tokens（DTCG）分工：
 * DTCG 给设计工具，这里给客户端工程师直接粘。
 *
 * 可见性沿用 getViewableTheme：已发布公开、本人未发布可读、其余 404。
 */
const TARGETS = ["ios", "android", "android-night"] as const;

type Target = (typeof TARGETS)[number];

function isTarget(value: string): value is Target {
  return (TARGETS as readonly string[]).includes(value);
}

function textResponse(body: string, contentType: string) {
  return new NextResponse(body, {
    headers: { "content-type": contentType, "cache-control": "private, no-store" },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = id.replace(/\.json$/, "");
  const target = new URL(req.url).searchParams.get("target") ?? "ios";

  if (!isTarget(target)) {
    return legacyJsonError("unknown_target", {
      status: 400,
      extras: { target, allowed: TARGETS },
    });
  }

  try {
    const builtIn = getBuiltInThemeStyles(slug);
    const theme = builtIn ? { name: builtIn.name, styles: builtIn.styles } : await getViewableTheme(slug);
    const styles = sanitizeStylesForExport(theme.styles as ThemeStyles);
    const input = { name: theme.name, light: styles.light, dark: styles.dark };

    if (target === "ios") return textResponse(themeToIosColors(input), "text/plain; charset=utf-8");
    return textResponse(
      themeToAndroidColors(input, target === "android" ? "light" : "dark"),
      "text/xml; charset=utf-8"
    );
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return legacyJsonError("theme_not_found", { status: 404, extras: { slug } });
  }
}
