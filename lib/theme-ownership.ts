import { getOwnedTheme } from "@/lib/theme-service";
import { ThemeNotFoundError } from "@/types/errors";

/**
 * 校验主题归属并返回最小身份（不存在与不属于当前用户统一按 404 处理，不泄露存在性）。
 * 供版本历史、社区操作等需要“先确认归属再读写”的服务复用。
 */
export async function requireOwnedTheme(
  userId: string,
  themeId: string
): Promise<{ id: string }> {
  const owned = await getOwnedTheme(userId, themeId);
  if (!owned) throw new ThemeNotFoundError("Theme not found or not owned by user");
  return { id: owned.id };
}
