import { verifyThemeAccessToken, looksLikeDbToken } from "@/lib/theme-access-token";
import { verifyDbToken } from "@/lib/theme-access-db-token";

/**
 * 私有主题的两种凭证载体，按顺序解析：
 * 1. `?t=` 短时签名链接（1 小时，适合复制给 AI 助手）
 * 2. `Authorization: Bearer`，两种令牌都认：
 *    - `zpat_` 开头 → 入库令牌，可逐个吊销
 *    - 其余 → 旧的签名式长期令牌（无法吊销，仅为兼容保留）
 *
 * 顺序不能反：URL 里的 `?t=` 永远只能是短时签名，不允许放 90 天令牌。
 */
export async function resolvePrivateAccess(request: Request): Promise<{ userId: string } | null> {
  const url = new URL(request.url);

  const shortLived = verifyThemeAccessToken(url.searchParams.get("t"));
  if (shortLived) return shortLived;

  const header = request.headers.get("authorization");
  if (!header) return null;

  const [scheme, raw] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !raw) return null;

  const token = raw.trim();
  if (!token) return null;

  if (looksLikeDbToken(token)) {
    return verifyDbToken(token);
  }

  return verifyThemeAccessToken(token);
}
