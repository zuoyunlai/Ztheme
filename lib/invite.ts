/**
 * 邀请制：可选的在注册前校验邀请码。
 *
 * 邀请码只存在服务端环境变量里，客户端只知道“是否需要填”。
 * 不引入邀请码表：当前规模用逗号分隔的环境变量足够；需要一次性/可撤销时
 * 再迁到数据库，不要把两套语义混在一起。
 */
import { createHash, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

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

  // 先哈希再定长比较：`===`/includes 会按首个不同字节提前返回，
  // 通过响应时间可以逐字符猜出邀请码。哈希消除长度差异后固定耗时比较，
  // 并且遍历全部候选（不中即返回）而不是命中就短路。
  const given = digest(normalized);
  let matched = false;
  for (const candidate of inviteCodesFromEnv(env)) {
    if (timingSafeEqual(given, digest(candidate))) matched = true;
  }
  return matched;
}
