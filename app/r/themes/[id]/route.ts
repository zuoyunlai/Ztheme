import { NextResponse } from "next/server";

import { getPublicTheme } from "@/actions/themes";
import { ThemeNotFoundError } from "@/types/errors";
import { generateThemeRegistryItemFromStyles } from "@/utils/registry/themes";
import { registryItemSchema } from "@/utils/registry/schema";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";
import { ThemeStyles } from "@/types/theme";
import { legacyJsonError } from "@/lib/error-response";

// 不设 force-static：内置主题虽是静态数据，但用户主题要运行期查库并按发布状态过滤

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // .json 只是响应后缀，内置主题与数据库主题共用同一个真实 id。
  const slug = id.replace(/\.json$/, "");

  try {
    // First, check if this is a built-in theme
    let themeName: string;
    let themeStyles: ThemeStyles;

    // 旧 slug（别名）解析到主键：改了 slug 也不必让已发布的链接 404
    const builtInTheme = getBuiltInThemeStyles(resolveSlug(slug));
    if (builtInTheme) {
      themeName = builtInTheme.name;
      themeStyles = builtInTheme.styles;
    } else {
      // Fall back to database lookup for user-saved themes
      const theme = await getPublicTheme(slug);
      themeName = theme.name;
      themeStyles = theme.styles;
    }

    // 公开导出面统一过滤：历史数据/预置里可能有非法声明值，
    // 不能原样交给下游 registry 消费者（与 tokens/brands 等子路由同一口径）。
    themeStyles = sanitizeStylesForExport(themeStyles);

    const generatedRegistryItem = generateThemeRegistryItemFromStyles(themeName, themeStyles);

    // 返回前再校验一次：本地 schema 覆盖本站实际产出的字段
    // （原先用 shadcn 官方 schema，为避免为它引入整个 CLI 包，已改为本地实现）
    const parsedRegistryItem = registryItemSchema.safeParse(generatedRegistryItem);
    if (!parsedRegistryItem.success) {
      console.error(
        "Could not parse the registry item from the database:",
        parsedRegistryItem.error.format()
      );

      return legacyJsonError("invalid_registry_item", { status: 500 });
    }

    // If the parsing is successful, we can safely access the data property
    // and return it as the registry item json being sure it's in a correct format.
    const registryItem = parsedRegistryItem.data;
    return new NextResponse(JSON.stringify(registryItem), {
      status: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json",
      },
    });
  } catch (e) {
    // 公开面不区分「不存在」和「无权看」：都回 404，避免用状态码探测未发布主题是否存在
    if (e instanceof ThemeNotFoundError) {
      return legacyJsonError("theme_not_found", { status: 404, extras: { slug } });
    }

    console.error("Error fetching the theme registry item:", e);

    return legacyJsonError("registry_fetch_failed", { status: 500 });
  }
}
