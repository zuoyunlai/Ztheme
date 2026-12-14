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
function readSecret(value: string | undefined | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length < 32 || PLACEHOLDERS.has(trimmed)) return null;
  return trimmed;
}

/**
 * better-auth 会用自己的优先级读密钥（BETTER_AUTH_SECRET 优先，缺失才 AUTH_SECRET）。
 * 这里必须与它保持一致，并且显式传给 betterAuth，避免「体检看 AUTH_SECRET、
 * 会话却用 BETTER_AUTH_SECRET」的分叉。
 *
 * 显式空串视为未设置（允许只配 AUTH_SECRET）；但非空的占位/短值直接判为不可用，
 * 不回落到另一把密钥——否则「复制 .env.example 后忘了替换」会被静默放过。
 */
export function resolveAuthSecret(env: EnvLike = process.env): string | null {
  const better = env.BETTER_AUTH_SECRET?.trim();
  if (better) return readSecret(better);
  return readSecret(env.AUTH_SECRET);
}

export function resolveSigningSecret(env: EnvLike = process.env): string | null {
  const raw = env.AUTH_SECRET ?? env.BETTER_AUTH_SECRET;
  return readSecret(raw);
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

export function requireAuthSecret(env: EnvLike = process.env): string {
  const secret = resolveAuthSecret(env);
  if (!secret) {
    throw new Error(
      "缺少可用的会话签名密钥：请设置 BETTER_AUTH_SECRET（至少 32 字符，且不能是示例占位值；未设置时回落到 AUTH_SECRET）"
    );
  }
  return secret;
}
