import { isAlipayConfigured } from "@/lib/alipay";
import { resolveSiteUrl } from "@/lib/site";

/**
 * 支付宝「即刻收」直连（NowPay direct）配置。
 *
 * 商品 ID 由管理小程序生成，这里只给默认值；需要切商品时用环境变量覆盖。
 * 应用密钥（ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY）只从环境变量读，
 * 与旧的网页支付共用同一套配置。
 */
export const DEFAULT_NOWPAY_PRODUCT_ID = "DIRECT_b8457ef19a3e31fca6ab33e67cfba8ab";

export function getNowpayProductId(env: NodeJS.ProcessEnv = process.env): string {
  return env.NOWPAY_PRODUCT_ID?.trim() || DEFAULT_NOWPAY_PRODUCT_ID;
}

/** 是否具备调用 NowPay OpenAPI 的支付宝应用凭证。 */
export function isNowpayConfigured(): boolean {
  return isAlipayConfigured();
}

/**
 * 购买完成后的页面返回地址（callback_url）。
 *
 * 接口要求必须是 HTTPS；本地开发没配公网隧道时返回 null，创单时不传这个可选参数，
 * 用户支付完成后手动回到站点刷新余额即可。可用 NOWPAY_CALLBACK_URL 覆盖。
 */
export function resolveNowpayCallbackUrl(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const explicit = env.NOWPAY_CALLBACK_URL?.trim();
  const raw = explicit || `${resolveSiteUrl(env).replace(/\/+$/, "")}/pricing?nowpay=return`;
  try {
    return new URL(raw).protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}
