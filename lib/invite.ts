/**
 * 邀请制：可选的在注册前校验邀请码。
 *
 * 邀请码只存在服务端环境变量里，客户端只知道“是否需要填”。
 * 不引入邀请码表：当前规模用逗号分隔的环境变量足够；需要一次性/可撤销时
 * 再迁到数据库，不要把两套语义混在一起。
 */
type Env = Record<string, string | undefined>;

export function inviteCodesFromEnv(env: Env = process.env): string[] {
  return (env.AUTH_SIGNUP_INVITE_CODES ?? "")
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
}

export function isInviteRequired(env: Env = process.env): boolean {
  return inviteCodesFromEnv(env).length > 0;
}

export function isInviteCodeValid(code: unknown, env: Env = process.env): boolean {
  if (typeof code !== "string") return false;
  const normalized = code.trim();
  if (!normalized) return false;
  return inviteCodesFromEnv(env).includes(normalized);
}
