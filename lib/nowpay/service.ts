import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { nowpayConsumption, nowpayPurchase } from "@/db/schema";
import { getNowpayProductId, isNowpayConfigured, resolveNowpayCallbackUrl } from "./config";
import { NOWPAY_METHODS, getNowpayGateway, type NowpayGateway } from "./gateway";
import { createNowpayRequestNo } from "./ids";
import {
  describeProductUnavailable,
  nowpayField,
  nowpayNumber,
  nowpayString,
  nowpayText,
  parseNowpayTime,
  type NowpayChargingOption,
  type NowpayProductState,
  type NowpayQuotaResult,
  type NowpayRaw,
} from "./types";

/** 调用网关；网络/验签异常统一转成 transportError，由调用方决定是否可重试。 */
async function callSafe(
  gateway: NowpayGateway,
  method: string,
  bizContent: Record<string, unknown>
): Promise<NowpayRaw> {
  try {
    const raw = await gateway.call(method, bizContent);
    return raw && typeof raw === "object" ? raw : { transportError: "EMPTY_RESPONSE" };
  } catch (error) {
    return { transportError: error instanceof Error ? error.name : "UnknownError" };
  }
}

function unavailableProduct(error: string, extra: Partial<NowpayProductState> = {}): NowpayProductState {
  return {
    configured: true,
    ok: false,
    error,
    capabilityStatus: null,
    productName: null,
    billingMode: null,
    quotaUnit: null,
    chargingOptions: [],
    enabled: false,
    ...extra,
  };
}

/**
 * 查询商品收费能力（charge.query）。
 *
 * billing_mode 与 quota_unit 以接口返回为准；只有 ENABLED 且确认为积分包、
 * 至少有一个有效档位时才允许新购。商品不可售时档位仍可能返回，不能只看非空。
 */
export async function getNowpayProductState(
  options: { gateway?: NowpayGateway } = {}
): Promise<NowpayProductState> {
  if (!isNowpayConfigured()) {
    return {
      configured: false,
      ok: false,
      error: "支付宝应用凭证尚未配置，暂不能购买。",
      capabilityStatus: null,
      productName: null,
      billingMode: null,
      quotaUnit: null,
      chargingOptions: [],
      enabled: false,
    };
  }

  const gateway = options.gateway ?? getNowpayGateway();
  const raw = await callSafe(gateway, NOWPAY_METHODS.chargeQuery, {
    out_product_id: getNowpayProductId(),
  });

  const transportError = nowpayString(raw.transportError);
  if (transportError) {
    return unavailableProduct("查询商品收费状态失败，请稍后再试。", {
      subCode: transportError,
      diagnostic: nowpayString(raw.transportErrorDetail),
    });
  }
  const code = nowpayString(raw.code);
  if (code !== "10000") {
    const subCode = nowpayString(nowpayField(raw, "subCode", "sub_code")) ?? code;
    const subMsg = nowpayString(nowpayField(raw, "subMsg", "sub_msg")) ?? "";
    return unavailableProduct("查询商品收费状态失败，请稍后再试。", {
      subCode,
      diagnostic: `code=${code ?? "?"} subCode=${subCode ?? "?"} ${subMsg}`.trim(),
    });
  }

  const optionRows = Array.isArray(raw.chargingOptions) ? raw.chargingOptions : [];
  const chargingOptions: NowpayChargingOption[] = [];
  for (const row of optionRows) {
    if (!row || typeof row !== "object") continue;
    const item = row as NowpayRaw;
    const skuId = nowpayString(item.skuId);
    const displayName = nowpayString(item.displayName);
    const price = nowpayText(item.price);
    const quotaAmount = nowpayNumber(item.quotaAmount);
    if (
      !skuId ||
      !displayName ||
      !price ||
      quotaAmount === undefined ||
      !Number.isInteger(quotaAmount) ||
      quotaAmount <= 0
    ) {
      continue;
    }
    chargingOptions.push({ skuId, displayName, price, quotaAmount });
  }
  chargingOptions.sort(
    (a, b) => a.quotaAmount - b.quotaAmount || a.skuId.localeCompare(b.skuId)
  );

  const capabilityStatus = nowpayString(raw.capabilityStatus) ?? null;
  const billingMode = nowpayString(raw.billingMode) ?? null;
  const quotaUnit = nowpayString(raw.quotaUnit) ?? null;
  const enabled =
    capabilityStatus === "ENABLED" &&
    billingMode === "QUANTITY" &&
    quotaUnit === "POINT" &&
    chargingOptions.length > 0;

  return {
    configured: true,
    ok: true,
    capabilityStatus,
    productName: nowpayString(raw.productName) ?? null,
    billingMode,
    quotaUnit,
    chargingOptions,
    enabled,
  };
}

/** 查询当前用户在本商品下的积分余额（quota.query）。查询失败绝不当作零余额。 */
export async function getNowpayQuota(
  userId: string,
  options: { gateway?: NowpayGateway } = {}
): Promise<NowpayQuotaResult> {
  if (!userId) return { ok: false, error: "缺少用户标识" };
  if (!isNowpayConfigured()) return { ok: false, error: "积分服务尚未配置" };

  const gateway = options.gateway ?? getNowpayGateway();
  const raw = await callSafe(gateway, NOWPAY_METHODS.quotaQuery, {
    out_product_id: getNowpayProductId(),
    external_buyer_id: userId,
  });

  const transportError = nowpayString(raw.transportError);
  if (transportError) {
    return {
      ok: false,
      error: "查询积分余额失败，请稍后重试。",
      subCode: transportError,
      diagnostic: nowpayString(raw.transportErrorDetail),
    };
  }
  const code = nowpayString(raw.code);
  if (code !== "10000") {
    const subCode = nowpayString(nowpayField(raw, "subCode", "sub_code")) ?? code;
    const subMsg = nowpayString(nowpayField(raw, "subMsg", "sub_msg")) ?? "";
    return {
      ok: false,
      error: "查询积分余额失败，请稍后重试。",
      subCode,
      diagnostic: `code=${code ?? "?"} subCode=${subCode ?? "?"} ${subMsg}`.trim(),
    };
  }

  const quotaUnit = nowpayString(nowpayField(raw, "quotaUnit", "quota_unit"));
  if (quotaUnit !== "POINT") {
    return { ok: false, error: "商品收费模式不是积分包。", subCode: "UNEXPECTED_QUOTA_UNIT" };
  }
  const total = nowpayNumber(raw.total);
  const used = nowpayNumber(raw.used);
  const remaining = nowpayNumber(raw.remaining);
  if (total === undefined || used === undefined || remaining === undefined) {
    return { ok: false, error: "积分余额响应格式异常。" };
  }
  return {
    ok: true,
    quota: {
      quotaUnit: "POINT",
      total,
      used,
      remaining,
      asOfTime: nowpayString(nowpayField(raw, "asOfTime", "as_of_time")) ?? "",
    },
  };
}

/** 最近若干条积分核销流水（「积分与用量」页展示与对账用）。 */
export async function listRecentNowpayConsumptions(userId: string, limit = 8) {
  return db
    .select({
      id: nowpayConsumption.id,
      feature: nowpayConsumption.feature,
      status: nowpayConsumption.status,
      amount: nowpayConsumption.amount,
      consumed: nowpayConsumption.consumed,
      compensatedAt: nowpayConsumption.compensatedAt,
      createdAt: nowpayConsumption.createdAt,
    })
    .from(nowpayConsumption)
    .where(eq(nowpayConsumption.userId, userId))
    .orderBy(desc(nowpayConsumption.createdAt))
    .limit(limit);
}

export type NowpayPurchaseResult =
  | {
      ok: true;
      outRequestNo: string;
      purchaseUrl: string;
      purchaseQrCode: string;
      expireTime: string;
    }
  | {
      ok: false;
      reason: "not_configured" | "product_unavailable" | "invalid_sku" | "upstream_error";
      message: string;
      subCode?: string;
      outRequestNo?: string;
    };

function purchaseErrorMessage(subCode: string | undefined): string {
  switch (subCode) {
    case "NOW_PAY_PRODUCT_NOT_PURCHASABLE":
      return "商品暂不可购买，请稍后再试。";
    case "NOW_PAY_CHARGING_OPTION_UNAVAILABLE":
      return "所选档位已下架，请刷新后重试。";
    case "NOW_PAY_PURCHASE_LINK_CREATING":
      return "购买入口正在创建，请稍后重试。";
    case "INVALID_PARAMETER":
    case "BILLING_MODE_NOT_SUPPORTED":
    case "NOW_PAY_BINDING_INVALID":
      return "购买入口创建失败，请稍后再试。";
    default:
      return "获取购买入口失败，请稍后再试。";
  }
}

/** 只接受受控的购买入口协议：手机直跳 alipays://，或支付宝返回的 HTTPS 页面。 */
function isAllowedPurchaseUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "alipays:" || protocol === "https:";
  } catch {
    return false;
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

async function markPurchase(
  id: string,
  values: Partial<typeof nowpayPurchase.$inferInsert>
): Promise<void> {
  await db
    .update(nowpayPurchase)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(nowpayPurchase.id, id));
}

/**
 * 获取购买链接（purchase.create）。
 *
 * 先校验商品可售与档位有效，再落库请求号并调用网关；传输失败用同一请求号与原参数
 * 重试一次。返回的链接/二维码不解析、不拼接，原样交给前端打开或展示。
 */
export async function createNowpayPurchase(
  input: { userId: string; skuId?: string },
  options: { gateway?: NowpayGateway } = {}
): Promise<NowpayPurchaseResult> {
  if (!isNowpayConfigured()) {
    return {
      ok: false,
      reason: "not_configured",
      message: "支付宝支付尚未配置，暂不能购买。",
    };
  }

  const gateway = options.gateway ?? getNowpayGateway();
  const skuId = input.skuId?.trim() || undefined;
  if (skuId && skuId.length > 64) {
    return { ok: false, reason: "invalid_sku", message: "所选档位无效，请刷新后重试。" };
  }

  const state = await getNowpayProductState({ gateway });
  if (!state.enabled) {
    return {
      ok: false,
      reason: "product_unavailable",
      message: describeProductUnavailable(state),
      subCode: state.subCode,
    };
  }
  if (skuId && !state.chargingOptions.some((option) => option.skuId === skuId)) {
    return { ok: false, reason: "invalid_sku", message: "所选档位已下架，请刷新后重试。" };
  }

  const productId = getNowpayProductId();
  const now = new Date();
  const outRequestNo = createNowpayRequestNo("purchase", now);
  const callbackUrl = resolveNowpayCallbackUrl();

  await db.insert(nowpayPurchase).values({
    id: outRequestNo,
    userId: input.userId,
    buyerId: input.userId,
    productId,
    skuId: skuId ?? null,
    status: "created",
    callbackUrl,
    createdAt: now,
    updatedAt: now,
  });

  const bizContent: Record<string, unknown> = {
    out_request_no: outRequestNo,
    out_product_id: productId,
    external_buyer_id: input.userId,
  };
  if (skuId) bizContent.sku_id = skuId;
  if (callbackUrl) bizContent.callback_url = callbackUrl;

  let raw = await callSafe(gateway, NOWPAY_METHODS.purchaseCreate, bizContent);
  if (nowpayString(raw.transportError)) {
    // 结果未知时沿用同一请求号与原参数重试一次（幂等由 out_request_no 保证）。
    raw = await callSafe(gateway, NOWPAY_METHODS.purchaseCreate, bizContent);
  }

  const transportError = nowpayString(raw.transportError);
  if (transportError) {
    await markPurchase(outRequestNo, {
      status: "unknown",
      lastErrorCode: transportError.slice(0, 120),
    });
    return {
      ok: false,
      reason: "upstream_error",
      message: "获取购买入口超时，请稍后重试。",
      outRequestNo,
    };
  }

  const code = nowpayString(raw.code);
  if (code !== "10000") {
    const subCode =
      nowpayString(nowpayField(raw, "subCode", "sub_code")) ?? code ?? "UNKNOWN";
    await markPurchase(outRequestNo, {
      status: "failed",
      lastErrorCode: subCode.slice(0, 120),
    });
    return {
      ok: false,
      reason: "upstream_error",
      message: purchaseErrorMessage(subCode),
      subCode,
      outRequestNo,
    };
  }

  const purchaseUrl = nowpayString(raw.purchaseUrl);
  const purchaseQrCode = nowpayString(raw.purchaseQrCode);
  const expireTime = nowpayString(raw.expireTime);
  if (
    !purchaseUrl ||
    !isAllowedPurchaseUrl(purchaseUrl) ||
    !purchaseQrCode ||
    !isHttpsUrl(purchaseQrCode) ||
    !expireTime
  ) {
    await markPurchase(outRequestNo, { status: "unknown", lastErrorCode: "INCOMPLETE_RESPONSE" });
    return {
      ok: false,
      reason: "upstream_error",
      message: "购买入口响应不完整，请稍后重试。",
      outRequestNo,
    };
  }

  await markPurchase(outRequestNo, {
    status: "ready",
    purchaseUrl,
    purchaseQrCode,
    expireAt: parseNowpayTime(expireTime),
    lastErrorCode: null,
  });

  return { ok: true, outRequestNo, purchaseUrl, purchaseQrCode, expireTime };
}
