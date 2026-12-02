import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { resolvePrivateAccess } from "@/lib/private-access";
import { themeTokenHasScope } from "@/lib/theme-access-token";
import { generateThemeRegistryItemFromStyles } from "@/utils/registry/themes";

/**
 * 私有单主题：令牌有效 **且** 主题属于令牌主人时才返回。
 *
 * 不属于本人一律 404（不是 403）——403 会让这个端点变成
 * 「猜 id 探测别人有没有这个主题」的工具。
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await resolvePrivateAccess(request);

  // R-02：显式要求 read scope。当前所有令牌都带 read，但把语义写出来，
  // 将来新增「只带 ai 的令牌」时这里不会漏。
  if (!access || !themeTokenHasScope(access.scope, "read")) {
    return NextResponse.json({ error: "链接无效或已过期" }, { status: 401 });
  }

  const { id } = await params;
  const themeId = id.replace(/\.json$/, "");

  const [row] = await db
    .select({ id: themeTable.id, name: themeTable.name, styles: themeTable.styles })
    .from(themeTable)
    .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, access.userId)))
    .limit(1);

  if (!row) {
    return NextResponse.json({ error: "主题不存在" }, { status: 404 });
  }

  const item = generateThemeRegistryItemFromStyles(row.name, row.styles);

  return NextResponse.json(item, { headers: { "Cache-Control": "no-store" } });
}
