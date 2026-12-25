import { randomBytes } from "node:crypto";

/**
 * 即刻收的商户请求号（out_request_no）。
 *
 * 购买入口请求与积分核销请求用不同前缀，各自全局唯一；超时重试必须复用原值。
 * 这里只在「确实要发起一笔新请求」时生成，不能拿它当重试手段。
 */
export function createNowpayRequestNo(
  kind: "purchase" | "consume",
  now: Date = new Date()
): string {
  const prefix = kind === "purchase" ? "NPB" : "NPC";
  return `${prefix}${now.getTime().toString(36)}${randomBytes(8).toString("hex")}`;
}
