"use server";

import { and, desc, eq, lt } from "drizzle-orm";
import { headers } from "next/headers";
import cuid from "cuid";

import { db } from "@/db";
import { theme as themeTable, themeVersion } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
  ErrorCode,
  ThemeNotFoundError,
  actionError,
  actionSuccess,
  type ActionResult,
} from "@/types/errors";
import type { ThemeStyles } from "@/types/theme";

// "use server" 文件只允许导出 async 函数，常量留在模块内（不导出）
const MAX_THEME_VERSIONS = 20;

async function getCurrentUserId(): Promise<string> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    throw new ThemeNotFoundError("Not authenticated");
  }
  return session.user.id;
}

/**
 * 写一条版本快照（内部用，不校验归属——调用方已经校验过）。
 *
 * 「先算 max+1 再插入」+ (theme_id, version) 唯一索引：
 * 并发保存时必有一方撞唯一约束，重算后再插，不会写出同号历史。
 */
export async function recordThemeVersion(
  themeId: string,
  name: string,
  styles: ThemeStyles
): Promise<void> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const [latest] = await db
      .select({ version: themeVersion.version })
      .from(themeVersion)
      .where(eq(themeVersion.themeId, themeId))
      .orderBy(desc(themeVersion.version))
      .limit(1);

    const next = (latest?.version ?? 0) + 1;

    try {
      await db.insert(themeVersion).values({
        id: cuid(),
        themeId,
        version: next,
        name,
        styles,
        createdAt: new Date(),
      });
    } catch (error) {
      // 23505 = unique_violation（Postgres 与 PGlite 一致）
      if ((error as { code?: string })?.code === "23505" && attempt === 0) continue;
      throw error;
    }

    // 只留最近 MAX_THEME_VERSIONS 版
    const cutoff = next - MAX_THEME_VERSIONS;
    if (cutoff > 0) {
      await db
        .delete(themeVersion)
        .where(and(eq(themeVersion.themeId, themeId), lt(themeVersion.version, cutoff + 1)));
    }
    return;
  }
}

export type ThemeVersionSummary = {
  version: number;
  name: string;
  createdAt: string;
};

/** 列出版本（只回摘要，不回整份 styles——列表用不着，徒增负载）。 */
export async function listThemeVersions(
  themeId: string
): Promise<ActionResult<ThemeVersionSummary[]>> {
  try {
    const userId = await getCurrentUserId();

    const [owned] = await db
      .select({ id: themeTable.id })
      .from(themeTable)
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
      .limit(1);

    if (!owned) throw new ThemeNotFoundError("Theme not found or not owned by user");

    const rows = await db
      .select({
        version: themeVersion.version,
        name: themeVersion.name,
        createdAt: themeVersion.createdAt,
      })
      .from(themeVersion)
      .where(eq(themeVersion.themeId, themeId))
      .orderBy(desc(themeVersion.version))
      .limit(MAX_THEME_VERSIONS);

    return actionSuccess(
      rows.map((r) => ({
        version: r.version,
        name: r.name,
        createdAt: r.createdAt.toISOString(),
      }))
    );
  } catch (error) {
    if (error instanceof ThemeNotFoundError) {
      return actionError(ErrorCode.THEME_NOT_FOUND, error.message);
    }
    throw error;
  }
}

/**
 * 回滚到某一版。
 *
 * 回滚本身也是**一次新的保存**：写回到 theme，再记一条新版本。
 * 这样历史永远只增不改，"回到 v3" 之后再保存也不会把 v4 覆盖掉。
 */
export async function restoreThemeVersion(
  themeId: string,
  version: number
): Promise<ActionResult<{ version: number; name: string }>> {
  try {
    const userId = await getCurrentUserId();

    const [owned] = await db
      .select()
      .from(themeTable)
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)))
      .limit(1);

    if (!owned) throw new ThemeNotFoundError("Theme not found or not owned by user");

    const [target] = await db
      .select()
      .from(themeVersion)
      .where(and(eq(themeVersion.themeId, themeId), eq(themeVersion.version, version)))
      .limit(1);

    if (!target) {
      return actionError(ErrorCode.UNKNOWN_ERROR, `版本 v${version} 不存在`);
    }

    await db
      .update(themeTable)
      .set({ styles: target.styles, name: target.name, updatedAt: new Date() })
      .where(and(eq(themeTable.id, themeId), eq(themeTable.userId, userId)));

    await recordThemeVersion(themeId, target.name, target.styles);

    // 不做 revalidateTag：主题读取走 react-query 失效（客户端）与每请求 cache()，
    // 这里没有长期缓存标签可失效，调了也是空操作。

    return actionSuccess({ version: target.version, name: target.name });
  } catch (error) {
    if (error instanceof ThemeNotFoundError) {
      return actionError(ErrorCode.THEME_NOT_FOUND, error.message);
    }
    throw error;
  }
}
