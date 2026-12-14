import { NextResponse } from "next/server";

import { getViewableTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { applyContrastPolicy, parseContrastPolicy } from "@/utils/contrast-policy";
import { themeToDtcg } from "@/utils/dtcg-export";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import type { ThemeStyles } from "@/types/theme";
import { legacyJsonError } from "@/lib/error-response";

/**
 * GET /r/themes/<slug>/tokens
 *
 * DTCG（Design Tokens Community Group）格式的令牌导出，给设计工具与 AI 用：
 * 颜色按 light/dark/brand 分组，radius、fontFamily 各自带 $type。
 *
 * 可选 `?contrast=clamp`（R-04）：套用对比度钳制并把每次改动写进
 * `$extensions["com.ztheme.contrast"]`。**默认 preserve，响应逐字节不变**——
 * 策略必须由调用方显式要求，不能替作者改配色。
 *
 * 可选 `?strict=1`：按 DTCG 稳定版输出颜色对象 / `{value,unit}` 尺寸，
 * 未导出的令牌键列进 `$extensions["com.ztheme.unsupported"]`；默认关闭以兼容
 * 接受原始 CSS 字符串的消费方。
 *
 * 可见性沿用 getViewableTheme：已发布公开、本人未发布可读、其余 404。
 * 注意：这不是 shadcn registry（那个在 /r/themes/<slug>），两者刻意分开——
 * DTCG 是给设计侧消费的，不需要塞进 registryItemSchema。
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const slug = id.replace(/\.json$/, "");

  try {
    const builtIn = getBuiltInThemeStyles(resolveSlug(slug));
    const theme = builtIn
      ? { name: builtIn.name, styles: builtIn.styles }
      : await getViewableTheme(slug);

    // ThemeStyles 已含 brands（types/theme.ts），这里编译期就有类型，不必手写结构
    const styles = sanitizeStylesForExport(theme.styles as ThemeStyles);

    const policy = parseContrastPolicy(new URL(req.url).searchParams.get("contrast"));
    const clamped = applyContrastPolicy(styles, policy);
    const strict = new URL(req.url).searchParams.get("strict") === "1";

    const dtcg = themeToDtcg(
      {
        name: theme.name,
        light: clamped.styles.light,
        dark: clamped.styles.dark,
        brands: clamped.styles.brands,
      },
      { strict }
    );

    if (clamped.adjustments.length) {
      const extensions = (dtcg.$extensions ?? {}) as Record<string, unknown>;
      dtcg.$extensions = {
        ...extensions,
        "com.ztheme.contrast": {
          policy: clamped.policy,
          adjustments: clamped.adjustments,
        },
      };
    }

    return NextResponse.json(dtcg, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    if (!isThemeNotFound(error)) throw error;
    return legacyJsonError("theme_not_found", { status: 404, extras: { slug } });
  }
}
