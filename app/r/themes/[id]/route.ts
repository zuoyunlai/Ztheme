import { NextResponse } from "next/server";

import { createLogger } from "@/lib/logger";

const logger = createLogger("registry");

import { isThemeNotFound } from "@/lib/error-identity";
import { normalizeThemeId } from "@/lib/theme-path";
import { resolveRouteTheme, themeNotFoundResponse } from "@/lib/route-theme";
import {
  generateThemeRegistryFromPreset,
  generateThemeRegistryItemFromStyles,
} from "@/utils/registry/themes";
import { registryItemSchema } from "@/utils/registry/schema";

// 不设 force-static：内置主题虽是静态数据，但用户主题要运行期查库并按发布状态过滤

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // .json 只是响应后缀，内置主题与数据库主题共用同一个真实 id。
  const slug = normalizeThemeId(id);

  try {
    const theme = await resolveRouteTheme(id, {
      visibility: "public",
      sanitize: true,
    });

    // 公开导出面统一过滤：历史数据/预置里可能有非法声明值，
    // 不能原样交给下游 registry 消费者（与 tokens/brands 等子路由同一口径）。
    // 内置预设与静态产物走同一构造器：registry item 的 name 一律用 slug；
    // 用户主题沿用展示名（与私有端点一致）。
    const generatedRegistryItem = theme.builtIn
      ? generateThemeRegistryFromPreset(theme.slug)
      : generateThemeRegistryItemFromStyles(theme.name, theme.styles);

    // 返回前再校验一次：本地 schema 覆盖本站实际产出的字段
    // （原先用 shadcn 官方 schema，为避免为它引入整个 CLI 包，已改为本地实现）
    const parsedRegistryItem = registryItemSchema.safeParse(generatedRegistryItem);
    if (!parsedRegistryItem.success) {
      logger.error("registry item 校验失败", {
        issues: parsedRegistryItem.error.format(),
      });

      return NextResponse.json({ error: "invalid_registry_item" }, { status: 500 });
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
    if (isThemeNotFound(e)) {
      return themeNotFoundResponse(slug);
    }

    logger.error("获取 registry item 失败", { error: e instanceof Error ? e.message : String(e) });

    return NextResponse.json({ error: "registry_fetch_failed" }, { status: 500 });
  }
}
