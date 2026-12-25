/**
 * 即刻收直连模式的纯类型与结果判型。
 *
 * 支付宝 SDK 会把响应字段转成 camelCase，这里同时兼容 snake_case（测试/原始返回），
 * 保证「先验签、再看 code、最后看业务状态」的判断只有这一份。
 */

export type NowpayRaw = Record<string, unknown>;

export interface NowpayChargingOption {
  skuId: string;
  displayName: string;
  /** 展示价格，单位元，原样来自接口（例如 "9.90"）。 */
  price: string;
  quotaAmount: number;
}

export interface NowpayProductState {
  /** 支付宝应用凭证是否已配置。 */
  configured: boolean;
  /** charge.query 是否成功返回。 */
  ok: boolean;
  error?: string;
  subCode?: string;
  /** 仅服务端诊断用（例如 SDK 异常/网关返回摘要），不要直接展示给终端用户。 */
  diagnostic?: string;
  capabilityStatus: string | null;
  productName: string | null;
  billingMode: string | null;
  quotaUnit: string | null;
  chargingOptions: NowpayChargingOption[];
  /** 只有 ENABLED + QUANTITY + POINT + 至少一个有效档位时才允许新购。 */
  enabled: boolean;
}

/** 商品不可售时的可读原因（按 capability_status 等结构化字段，不按 sub_msg 文案）。 */
export function describeProductUnavailable(state: NowpayProductState): string {
  if (!state.configured) return "支付宝支付接入中，暂不能购买。";
  if (!state.ok) return state.error ?? "暂时无法读取商品信息，请稍后再试。";
  if (
    state.billingMode &&
    (state.billingMode !== "QUANTITY" || state.quotaUnit !== "POINT")
  ) {
    return "商品收费模式不是积分包，暂不能购买。";
  }
  switch (state.capabilityStatus) {
    case "PENDING":
      return "商品正在审核，通过后即可购买。";
    case "CONFIGURING":
      return "商品配置尚未完成，请稍后再试。";
    case "ACTION_REQUIRED":
      return "商品需要在“即刻收”小程序完成认证或签约后才能购买。";
    case "NOT_CONFIGURED":
      return "未找到商品收费配置，请确认商品 ID 与商户账号。";
    case "DISABLED":
      return "商品已下架，暂不能新增购买。";
    case "TERMINATED":
      return "商品已归档，暂不能购买。";
    default:
      return "商品暂不可购买，请稍后再试。";
  }
}

export interface NowpayQuota {
  quotaUnit: "POINT";
  total: number;
  used: number;
  remaining: number;
  asOfTime: string;
}

export type NowpayQuotaResult =
  | { ok: true; quota: NowpayQuota }
  | { ok: false; error: string; subCode?: string; diagnostic?: string };

export type NowpayVerifyOutcome =
  | {
      kind: "succeeded";
      /** 本次实际扣减量，来自 SUCCEEDED 响应。 */
      consumed: number;
      /** 该笔扣减后的余额；接口可能缺省，缺省时保持 null，不猜。 */
      remaining: number | null;
      quotaUnit: string | null;
    }
  | { kind: "failed"; reason: "insufficient" | "rejected"; subCode?: string }
  | { kind: "processing" }
  | { kind: "unknown"; subCode?: string; transportError?: string };

export function nowpayField(raw: NowpayRaw, camel: string, snake: string): unknown {
  return raw[camel] ?? raw[snake];
}

export function nowpayString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** 字符串或数字都转成展示文本（价格等字段）。 */
export function nowpayText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

export function nowpayNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/**
 * 解析 Asia/Shanghai 的 "yyyy-MM-dd HH:mm:ss"。
 * 接口已声明时区，不能按服务器本地时区解析。
 */
export function parseNowpayTime(value: string | undefined): Date | null {
  if (!value) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(value.trim());
  if (!match) return null;
  const parsed = new Date(`${match[1]}T${match[2]}+08:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** 这些 sub_code 表示请求被确定拒绝（参数/商品配置问题），不会产生扣减。 */
const DEFINITE_REJECTION_SUBCODES = new Set([
  "INVALID_PARAMETER",
  "BILLING_MODE_NOT_SUPPORTED",
  "NOW_PAY_BINDING_INVALID",
]);

/**
 * 把 quota.verify / quota.refresh 的原始响应归类。
 *
 * 只有 code=10000 且 consumeStatus=SUCCEEDED 才算成功；PROCESSING、超时、
 * 系统错误、CONSUME_REQUEST_NOT_FOUND、幂等冲突等都算待确认，调用方必须保留原请求号。
 */
export function classifyVerifyOutcome(
  raw: NowpayRaw | null | undefined
): NowpayVerifyOutcome {
  if (!raw) return { kind: "unknown" };
  const transportError = nowpayString(raw.transportError);
  if (transportError) return { kind: "unknown", transportError };

  const code = nowpayString(raw.code);
  const subCode = nowpayString(nowpayField(raw, "subCode", "sub_code"));

  if (code === "10000") {
    const status = nowpayString(nowpayField(raw, "consumeStatus", "consume_status"));
    if (status === "SUCCEEDED") {
      const consumed = nowpayNumber(raw.consumed);
      // 成功却没有实扣量：不能补零，也不能当作成功去交付。
      if (consumed === undefined || consumed <= 0) return { kind: "unknown", subCode };
      return {
        kind: "succeeded",
        consumed,
        remaining: nowpayNumber(raw.remaining) ?? null,
        quotaUnit: nowpayString(nowpayField(raw, "quotaUnit", "quota_unit")) ?? null,
      };
    }
    if (status === "FAILED") return { kind: "failed", reason: "rejected", subCode };
    if (status === "PROCESSING") return { kind: "processing" };
    return { kind: "unknown", subCode };
  }

  if (subCode === "NOW_PAY_QUOTA_INSUFFICIENT") {
    return { kind: "failed", reason: "insufficient", subCode };
  }
  if (subCode && DEFINITE_REJECTION_SUBCODES.has(subCode)) {
    return { kind: "failed", reason: "rejected", subCode };
  }
  return { kind: "unknown", subCode };
}
