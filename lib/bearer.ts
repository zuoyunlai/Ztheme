/**
 * Authorization 头的唯一解析入口。
 *
 * 历史上三处各写一份：OAuth 用 `startsWith("Bearer ")`（大小写敏感、双空格即失效），
 * 私有令牌与 AI 入口用 `split(" ")`（大小写不敏感）。RFC 7235 规定 auth-scheme
 * 大小写不敏感，于是同一枚令牌在两条路径上行为不同——排查时完全看不出原因。
 */
export function parseBearer(header: string | null | undefined): string | null {
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const [scheme, ...rest] = parts;
  if (!scheme || scheme.toLowerCase() !== "bearer") return null;
  const token = rest.join("");
  return token || null;
}
