import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * 私有主题的访问令牌：只给「用户自己的 AI」一条短时只读链接。
 *
 * 取舍说明：
 * - 只做**短时签名 URL**（默认 1 小时），暂不做长期 PAT。
 *   URL 一定会被复制进聊天记录、截图、终端日志；长期密钥一旦流出等于永久后门，
 *   要长期接入应该走 Authorization: Bearer，而不是把密钥塞进地址里。
 * - 密钥只读 AUTH_SECRET / BETTER_AUTH_SECRET，**不回落到任何默认值**——
 *   有默认值就意味着任何人都能伪造令牌读别人的私有主题。
 */
/** 短时链接：给「复制一条丢给 AI」用，泄漏面小。 */
const DEFAULT_TTL_SECONDS = 60 * 60;

/**
 * 长期令牌（PAT）：只接受 Authorization: Bearer，**不接受放在 URL 里**。
 * 90 天，签名式、不入库，因此无法单独吊销——吊销手段是轮换 AUTH_SECRET（会让全部令牌失效）。
 * 要支持逐个吊销就得建表存 hash，那是后一步的事。
 */
const LONG_TTL_SECONDS = 60 * 60 * 24 * 90;

function getSecret(): string {
  const value = process.env.AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (!value) {
    throw new Error("缺少 AUTH_SECRET（或 BETTER_AUTH_SECRET），无法签发私有主题令牌");
  }
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export interface ThemeAccessToken {
  userId: string;
  expiresAt: number;
  token: string;
}

export function createThemeAccessToken(
  userId: string,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): ThemeAccessToken {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  const uid = Buffer.from(userId, "utf8").toString("base64url");
  const payload = `v1.${uid}.${expiresAt}`;
  return { userId, expiresAt, token: `${payload}.${sign(payload)}` };
}

/** 入库令牌的前缀，便于从 Authorization 头一眼区分「签名令牌」与「数据库令牌」。 */
export const DB_TOKEN_PREFIX = "zpat_";

/** 生成明文令牌（只在创建时返回一次）与其 SHA-256 指纹（入库的那份）。 */
export function generateDbToken(): { token: string; hash: string } {
  const raw = randomBytes(32).toString("base64url");
  const token = `${DB_TOKEN_PREFIX}${raw}`;
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function looksLikeDbToken(token: string): boolean {
  return token.startsWith(DB_TOKEN_PREFIX);
}

export function createLongLivedToken(userId: string): ThemeAccessToken {
  return createThemeAccessToken(userId, LONG_TTL_SECONDS);
}

/**
 * 从 Authorization 头取 Bearer 令牌并校验。
 * 只认这一种载体——把 90 天令牌塞进 URL 会随聊天记录、截图、日志外泄。
 */
export function verifyBearerToken(request: Request): { userId: string } | null {
  const header = request.headers.get("authorization") ?? request.headers.get("Authorization");
  if (!header) return null;

  const [scheme, value] = header.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !value) return null;

  return verifyThemeAccessToken(value.trim());
}

/** 校验令牌，失败一律返回 null（调用方据此回 401/404，不要区分原因）。 */
export function verifyThemeAccessToken(token: string | null): { userId: string } | null {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;

  const [version, uid, expRaw, sig] = parts;
  const payload = `${version}.${uid}.${expRaw}`;
  const expected = sign(payload);

  const given = Buffer.from(sig, "utf8");
  const computed = Buffer.from(expected, "utf8");
  if (given.length !== computed.length || !timingSafeEqual(given, computed)) return null;

  const expiresAt = Number(expRaw);
  if (!Number.isFinite(expiresAt) || expiresAt * 1000 < Date.now()) return null;

  try {
    const userId = Buffer.from(uid, "base64url").toString("utf8");
    return userId ? { userId } : null;
  } catch {
    return null;
  }
}
