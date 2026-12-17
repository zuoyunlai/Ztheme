import { createHash } from "node:crypto";

/**
 * 令牌指纹：入库只存 SHA-256 hex，不存明文。
 * OAuth 访问/刷新令牌与 theme-access 令牌共用同一份实现。
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
