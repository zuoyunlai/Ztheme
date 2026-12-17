import { NextResponse } from "next/server";

import { isThemeNotFound } from "@/lib/error-identity";
import { PRIVATE_NO_STORE_HEADERS } from "@/lib/http-cache";
import { normalizeThemeId } from "@/lib/theme-path";
import { resolveRouteTheme, themeNotFoundResponse } from "@/lib/route-theme";
import { themeToAndroidColors, themeToIosColors } from "@/utils/platform-export";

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
    headers: { "content-type": contentType, ...PRIVATE_NO_STORE_HEADERS },
  });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = normalizeThemeId(id);
  const target = new URL(req.url).searchParams.get("target") ?? "ios";

  if (!isTarget(target)) {
    return NextResponse.json(
      { error: "unknown_target", target, allowed: TARGETS },
      { status: 400 }
    );
  }

  try {
    const theme = await resolveRouteTheme(id, {
      visibility: "viewable",
      sanitize: true,
    });
    const input = { name: theme.name, light: theme.styles.light, dark: theme.styles.dark };

    if (target === "ios") return textResponse(themeToIosColors(input), "text/plain; charset=utf-8");
    return textResponse(
      themeToAndroidColors(input, target === "android" ? "light" : "dark"),
      "text/xml; charset=utf-8"
    );
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return themeNotFoundResponse(slug);
  }
}
