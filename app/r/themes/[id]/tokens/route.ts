import { NextResponse } from "next/server";

import { getViewableTheme } from "@/actions/themes";
import { themeToDtcg } from "@/utils/dtcg-export";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import type { ThemeStyles } from "@/types/theme";

/**
 * GET /r/themes/<slug>/tokens
 *
 * DTCG（Design Tokens Community Group）格式的令牌导出，给设计工具与 AI 用：
 * 颜色按 light/dark/brand 分组，radius、fontFamily 各自带 $type。
 *
 * 可见性沿用 getViewableTheme：已发布公开、本人未发布可读、其余 404。
 * 注意：这不是 shadcn registry（那个在 /r/themes/<slug>），两者刻意分开——
 * DTCG 是给设计侧消费的，不需要塞进 registryItemSchema。
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const slug = id.replace(/\.json$/, "");

  try {
    const builtIn = getBuiltInThemeStyles(slug);
    const theme = builtIn
      ? { name: builtIn.name, styles: builtIn.styles }
      : await getViewableTheme(slug);

    // ThemeStyles 已含 brands（types/theme.ts），这里编译期就有类型，不必手写结构
    const styles = sanitizeStylesForExport(theme.styles as ThemeStyles);

    const dtcg = themeToDtcg({
      name: theme.name,
      light: styles.light,
      dark: styles.dark,
      brands: styles.brands,
    });

    return NextResponse.json(dtcg, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if ((error as Error)?.name !== "ThemeNotFoundError") throw error;
    return NextResponse.json({ error: "theme_not_found", slug }, { status: 404 });
  }
}
