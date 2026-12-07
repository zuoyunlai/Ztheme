type EnvLike = Record<string, string | undefined>;

/** 已知的示例/占位密钥：出现在生产等于没设。 */
const PLACEHOLDERS = new Set([
  "YOUR_BETTER_AUTH_SECRET",
  "YOUR_AUTH_SECRET",
  "changeme",
  "change-me",
  "secret",
]);

/**
 * 全站唯一的签名密钥解析（会话、私有主题令牌、短时链接共用）。
 *
 * 之前两处各写一份：env 体检只认 BETTER_AUTH_SECRET 且校验长度，
 * theme-access-token 认 AUTH_SECRET ?? BETTER_AUTH_SECRET 但**只判非空**。
 * 于是「AUTH_SECRET=changeme」能签发可被猜到的私有主题链接，而体检不报错。
 * 统一到这里后，签发与体检对「什么算可用密钥」只有一种答案。
 */
export function resolveSigningSecret(env: EnvLike = process.env): string | null {
  const raw = env.AUTH_SECRET ?? env.BETTER_AUTH_SECRET;
  if (!raw) return null;
  const value = raw.trim();
  if (!value || value.length < 32 || PLACEHOLDERS.has(value)) return null;
  return value;
}

export function requireSigningSecret(env: EnvLike = process.env): string {
  const secret = resolveSigningSecret(env);
  if (!secret) {
    throw new Error(
      "缺少可用的签名密钥：请设置 AUTH_SECRET / BETTER_AUTH_SECRET（至少 32 字符，且不能是示例占位值）"
    );
  }
  return secret;
}
