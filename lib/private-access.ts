import {
  MAX_SHORT_LINK_TTL_SECONDS,
  looksLikeDbToken,
  verifyThemeAccessToken,
} from "@/lib/theme-access-token";
import { verifyDbToken } from "@/lib/theme-access-db-token";

/**
 * 私有主题的两种凭证载体，按顺序解析：
 * 1. `?t=` 短时签名链接（1 小时、只读，适合复制给 AI 助手）
 * 2. `Authorization: Bearer`，两种令牌都认：
 *    - `zpat_` 开头 → 入库令牌，可逐个吊销
 *    - 其余 → 签名式令牌（v1 兼容期视为只读 / v2 按载荷里的 scope）
 *
 * 顺序不能反：URL 里的 `?t=` 永远只能是短时签名，不允许放 90 天令牌。
 *
 * R-02/R-03：这条约束现在**在代码里强制**——`?t=` 分支带时长上限，
 * 90 天令牌距今远超 1 小时，会被直接挡下；以前它只写在注释里，
 * 校验函数只验签名与过期、不验时长，注释里的不变量在代码层没有落地。
 *
 * 返回的 scope 决定这份凭证能做什么：只读链接是 `read`，
 * 能不能当 AI 身份（消耗额度、调模型）由调用方按 scope 判断。
 */
export async function resolvePrivateAccess(
  request: Request
): Promise<{ userId: string; scope: string } | null> {
  const url = new URL(request.url);

  const shortLived = verifyThemeAccessToken(url.searchParams.get("t"), {
    maxTtlSeconds: MAX_SHORT_LINK_TTL_SECONDS,
  });
  if (shortLived) return shortLived;

  const header = request.headers.get("authorization");
  if (!header) return null;

  const [scheme, raw] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !raw) return null;

  const token = raw.trim();
  if (!token) return null;

  if (looksLikeDbToken(token)) {
    const db = await verifyDbToken(token);
    return db ? { userId: db.userId, scope: db.scope } : null;
  }

  return verifyThemeAccessToken(token);
}
