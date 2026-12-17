import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { requireSigningSecret } from "@/lib/signing-secret";
import { hashToken } from "@/lib/token-hash";

/**
 * 私有主题的访问令牌：给「用户自己的 AI」一条短时只读链接，
 * 以及给 CLI / agent 的可吊销长期令牌（PAT）。
 *
 * 取舍说明：
 * - 短时签名 URL（默认 1 小时）是给「复制一条丢给 AI」用的，泄漏面小。
 * - 长期接入走 Authorization: Bearer；入库式 PAT 可逐个吊销。
 * - 密钥只读 AUTH_SECRET / BETTER_AUTH_SECRET，**不回落到任何默认值**——
 *   有默认值就意味着任何人都能伪造令牌读别人的私有主题。
 *
 * R-02：令牌现在**带 scope**。
 *
 * 改动前的载荷是 `v1.<uid>.<exp>.<sig>`——没有任何语义标记，于是
 * 「1 小时、只读、复制给 AI 助手看我的主题」这条链接令牌，
 * 放进 Authorization 头就能消耗额度、调模型、写库：
 * 凭据的读写语义没落在格式层，防线只能靠每个调用点自觉。
 *
 * 现在：
 * - `v2.<scope>.<uid>.<exp>.<sig>`：scope 显式写在载荷里
 * - `v1.<uid>.<exp>.<sig>`：兼容期，scope 视为 `read`（**不能当 AI 凭据**）
 *
 * scope 的含义：
 * - `read`：只能读私有主题
 * - `ai`：可以作为 AI 身份（消耗额度、调模型、写库）
 */

/** 令牌能做什么。 */
export type ThemeTokenScope = "read" | "ai";

/** 短时链接的默认时长。 */
export const DEFAULT_TTL_SECONDS = 60 * 60;

/**
 * 短时链接的最大时长。
 *
 * URL 里的 `?t=` 只允许短时令牌——它一定会被复制进聊天记录、截图、
 * 终端日志。历史上 90 天令牌也能塞进 URL，是因为校验只验签名与过期、
 * 不验时长；这条上限把这个洞关掉。
 */
export const MAX_SHORT_LINK_TTL_SECONDS = 60 * 60;

/** 入库式 PAT 的默认 scope：既能读私有主题，也能作为 CLI/agent 的 AI 身份。 */
export const DEFAULT_DB_TOKEN_SCOPE = "read,ai";

/** scope 是否包含某一项。存库用逗号分隔字符串，便于直接加列与索引。 */
export function themeTokenHasScope(
  scope: string | ThemeTokenScope | null | undefined,
  want: ThemeTokenScope
): boolean {
  if (!scope) return false;
  return scope
    .split(",")
    .map((item) => item.trim())
    .includes(want);
}

function getSecret(): string {
  // 与 env 体检共用同一判定：非空、≥32 字符、非占位值。
  // 旧实现只判非空，AUTH_SECRET=changeme 也能签出可猜的私有主题链接。
  return requireSigningSecret();
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export interface ThemeAccessToken {
  userId: string;
  expiresAt: number;
  token: string;
  scope: ThemeTokenScope;
}

/**
 * 签发一条短时签名令牌。
 *
 * 默认 1 小时、scope=read。第二参数兼容旧的 number 写法（TTL 秒）。
 */
export function createThemeAccessToken(
  userId: string,
  options: { ttlSeconds?: number; scope?: ThemeTokenScope } | number = {}
): ThemeAccessToken {
  const ttlSeconds =
    typeof options === "number" ? options : (options.ttlSeconds ?? DEFAULT_TTL_SECONDS);
  const scope: ThemeTokenScope = typeof options === "number" ? "read" : (options.scope ?? "read");

  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const uid = Buffer.from(userId, "utf8").toString("base64url");
  const payload = `v2.${scope}.${uid}.${expiresAt}`;
  return { userId, expiresAt, token: `${payload}.${sign(payload)}`, scope };
}

/** 入库令牌的前缀，便于从 Authorization 头一眼区分「签名令牌」与「数据库令牌」。 */
export const DB_TOKEN_PREFIX = "zpat_";

/** 生成明文令牌（只在创建时返回一次）与其 SHA-256 指纹（入库的那份）。 */
export function generateDbToken(): { token: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  const token = `${DB_TOKEN_PREFIX}${raw}`;
  return { token, hash: hashToken(token) };
}

export { hashToken };

export function looksLikeDbToken(token: string): boolean {
  return token.startsWith(DB_TOKEN_PREFIX);
}

/** 是否是 theme-access 的签名令牌（v1./v2. 开头）。 */
export function looksLikeSignedToken(token: string): boolean {
  return token.startsWith("v1.") || token.startsWith("v2.");
}

/** 是否属于 theme-access 体系（入库 PAT 或签名令牌）。 */
export function looksLikeThemeAccessToken(token: string): boolean {
  return looksLikeDbToken(token) || looksLikeSignedToken(token);
}

/**
 * 校验签名令牌，失败一律返回 null（调用方据此回 401/404，不要区分原因）。
 *
 * `maxTtlSeconds`：可选的时长上限。用于「URL 里的 ?t= 只允许短时令牌」
 * 这条约束——90 天令牌距今远超 1 小时，会被这条上限挡下。
 */
export function verifyThemeAccessToken(
  token: string | null,
  options: { maxTtlSeconds?: number } = {}
): { userId: string; scope: ThemeTokenScope } | null {
  if (!token) return null;

  const parts = token.split(".");
  // v2: v2.<scope>.<uid>.<exp>.<sig>（5 段）；v1: v1.<uid>.<exp>.<sig>（4 段）
  if (parts.length !== 5 && parts.length !== 4) return null;

  const isV2 = parts.length === 5;
  const version = parts[0];
  if (version !== (isV2 ? "v2" : "v1")) return null;

  const scopeRaw = isV2 ? parts[1] : "read";
  if (scopeRaw !== "read" && scopeRaw !== "ai") return null;
  const scope: ThemeTokenScope = scopeRaw;

  const uid = isV2 ? parts[2] : parts[1];
  const expRaw = isV2 ? parts[3] : parts[2];
  const sig = parts[parts.length - 1];
  if (!uid || !expRaw || !sig) return null;

  const payload = `${version}.${isV2 ? scope + "." : ""}${uid}.${expRaw}`;
  const expected = sign(payload);

  const given = Buffer.from(sig, "utf8");
  const computed = Buffer.from(expected, "utf8");
  if (given.length !== computed.length || !timingSafeEqual(given, computed)) return null;

  const expiresAt = Number(expRaw);
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 < Date.now()) return null;

  // 时长上限：挡住「90 天令牌塞进 ?t=」这类用法。
  if (options.maxTtlSeconds !== undefined) {
    const remaining = expiresAt - Math.floor(Date.now() / 1000);
    if (remaining > options.maxTtlSeconds) return null;
  }

  try {
    const userId = Buffer.from(uid, "base64url").toString("utf8");
    return userId ? { userId, scope } : null;
  } catch {
    return null;
  }
}
