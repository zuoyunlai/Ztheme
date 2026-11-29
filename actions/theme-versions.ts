"use server";

import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import {
  ErrorCode,
  ThemeNotFoundError,
  actionError,
  type ActionResult,
} from "@/types/errors";
import {
  getThemeVersionDiffForUser,
  listThemeVersionsForUser,
  restoreThemeVersionForUser,
  type ThemeVersionSummary,
} from "@/lib/theme-version-service";
import type { ThemeVersionDiff } from "@/utils/theme-token-diff";

export type { ThemeVersionSummary } from "@/lib/theme-version-service";

/**
 * 版本历史的客户端入口：身份只来自会话。
 *
 * 真正的实现与归属校验在 lib/theme-version-service（只能在服务端 import）。
 * 之前的 `actingUserId` 参数曾被注册成客户端可调用的 Server Action，
 * 等于允许任何人读别人的版本历史——参数里永远不能承载身份。
 */
async function requireUserId(): Promise<string> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) {
    throw new ThemeNotFoundError("Not authenticated");
  }
  return session.user.id;
}

export async function listThemeVersions(
  themeId: string
): Promise<ActionResult<ThemeVersionSummary[]>> {
  try {
    return await listThemeVersionsForUser(await requireUserId(), themeId);
  } catch (error) {
    if (error instanceof ThemeNotFoundError) {
      return actionError(ErrorCode.THEME_NOT_FOUND, error.message);
    }
    throw error;
  }
}

export async function getThemeVersionDiff(
  themeId: string,
  fromVersion: number,
  toVersion: number
): Promise<ActionResult<ThemeVersionDiff>> {
  try {
    return await getThemeVersionDiffForUser(
      await requireUserId(),
      themeId,
      fromVersion,
      toVersion
    );
  } catch (error) {
    if (error instanceof ThemeNotFoundError) {
      return actionError(ErrorCode.THEME_NOT_FOUND, error.message);
    }
    throw error;
  }
}

export async function restoreThemeVersion(
  themeId: string,
  version: number
): Promise<ActionResult<{ version: number; name: string }>> {
  try {
    return await restoreThemeVersionForUser(await requireUserId(), themeId, version);
  } catch (error) {
    if (error instanceof ThemeNotFoundError) {
      return actionError(ErrorCode.THEME_NOT_FOUND, error.message);
    }
    throw error;
  }
}
