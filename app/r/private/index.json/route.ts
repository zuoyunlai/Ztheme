import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { verifyBearerToken, verifyThemeAccessToken } from "@/lib/theme-access-token";

/**
 * 私有主题索引：只列出令牌所属用户**未发布**的主题。
 * 令牌无效/过期 → 401（此时不存在枚举风险，因为根本没有可用资源）。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  // 两种载体：短时 `?t=`（可分享给 AI）或长期 PAT（只走 Authorization 头）
  const access = verifyThemeAccessToken(url.searchParams.get("t")) ?? verifyBearerToken(request);

  if (!access) {
    return NextResponse.json({ error: "链接无效或已过期" }, { status: 401 });
  }

  const rows = await db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .where(eq(themeTable.userId, access.userId))
    .orderBy(desc(themeTable.updatedAt));

  return NextResponse.json(
    {
      count: rows.length,
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        updatedAt: row.updatedAt,
        url: `${url.origin}/r/private/themes/${row.id}?t=${url.searchParams.get("t") ?? ""}`,
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
