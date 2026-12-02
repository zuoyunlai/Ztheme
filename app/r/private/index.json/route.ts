import { NextResponse } from "next/server";
import { and, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { communityTheme, theme as themeTable } from "@/db/schema";
import { resolvePrivateAccess } from "@/lib/private-access";
import { themeTokenHasScope } from "@/lib/theme-access-token";

/**
 * 私有主题索引：只列出令牌所属用户**未发布**的主题。
 * 令牌无效/过期 → 401（此时不存在枚举风险，因为根本没有可用资源）。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const access = await resolvePrivateAccess(request);

  // R-02：显式要求 read scope。当前所有令牌都带 read，但把语义写出来，
  // 将来新增「只带 ai 的令牌」时这里不会漏。
  if (!access || !themeTokenHasScope(access.scope, "read")) {
    return NextResponse.json({ error: "链接无效或已过期" }, { status: 401 });
  }

  const rows = await db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .leftJoin(communityTheme, eq(themeTable.id, communityTheme.themeId))
    .where(and(eq(themeTable.userId, access.userId), isNull(communityTheme.id)))
    .orderBy(desc(themeTable.updatedAt));

  // 短时链接把 ?t= 带进每条结果；Bearer 调用不能生成空的 ?t=
  const linkToken = url.searchParams.get("t");

  return NextResponse.json(
    {
      count: rows.length,
      items: rows.map((row) => {
        const base = `${url.origin}/r/private/themes/${row.id}`;
        return {
          id: row.id,
          name: row.name,
          updatedAt: row.updatedAt,
          url: linkToken ? `${base}?t=${encodeURIComponent(linkToken)}` : base,
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
