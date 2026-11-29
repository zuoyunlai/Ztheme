import { NextResponse } from "next/server";

import { getPublicTheme } from "@/actions/themes";
import { ThemeNotFoundError } from "@/types/errors";
import { generateThemeRegistryItemFromStyles } from "@/utils/registry/themes";
import { registryItemSchema } from "@/utils/registry/schema";
import { getBuiltInThemeStyles } from "@/utils/theme-preset-defaults";
import { resolveSlug } from "@/utils/preset-lifecycle";
import { ThemeStyles } from "@/types/theme";

// 不设 force-static：内置主题虽是静态数据，但用户主题要运行期查库并按发布状态过滤

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    // First, check if this is a built-in theme
    let themeName: string;
    let themeStyles: ThemeStyles;

    // 旧 slug（别名）解析到主键：改了 slug 也不必让已发布的链接 404
    const builtInTheme = getBuiltInThemeStyles(resolveSlug(id.replace(/\.json$/, "")));
    if (builtInTheme) {
      themeName = builtInTheme.name;
      themeStyles = builtInTheme.styles;
    } else {
      // Fall back to database lookup for user-saved themes
      const theme = await getPublicTheme(id);
      themeName = theme.name;
      themeStyles = theme.styles;
    }

    const generatedRegistryItem = generateThemeRegistryItemFromStyles(themeName, themeStyles);

    // 返回前再校验一次：本地 schema 覆盖本站实际产出的字段
    // （原先用 shadcn 官方 schema，为避免为它引入整个 CLI 包，已改为本地实现）
    const parsedRegistryItem = registryItemSchema.safeParse(generatedRegistryItem);
    if (!parsedRegistryItem.success) {
      console.error(
        "Could not parse the registry item from the database:",
        parsedRegistryItem.error.format()
      );

      return new NextResponse("Unexpected registry item format.", {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      });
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
      return new NextResponse("Theme not found.", {
        status: 404,
        headers: {
          "Content-Type": "application/json",
        },
      });
    }

    console.error("Error fetching the theme registry item:", e);

    return new NextResponse("Failed to fetch the theme registry item.", {
      status: 500,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }
}
