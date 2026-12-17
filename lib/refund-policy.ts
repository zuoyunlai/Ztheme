/**
 * 退款策略。
 *
 * 设计取舍：**按未使用天数比例退**，而不是「固定扣掉一个比例」。
 *
 * 曾经考虑过「7 天内退 60%」（即固定扣 40%）——那个方案有问题：
 * 用户付 ¥30 用了 3 天就退，只拿回 ¥18，等于这 3 天收了他 ¥12，
 * 而正常是 ¥1/天。从用户视角这是罚金而不是结算，也很难说成「合理费用」。
 *
 * 按比例退的逻辑用户自己就能算：用了 3 天 → 还剩 27 天 → 退 27/30。
 * 同样能防住「用满 30 天再退」——7 天窗口一过就不再退，
 * 而窗口内的滥用最多让平台损失几天的钱加手续费。
 *
 * 另外给了一个小让步：前 3 天内全额退。理由是首购体验，
 * 且此时平台的实际损失只有支付手续费（支付宝约 0.6%）。
 */

/** 退款申请窗口（天）。超过这个天数不再接受退款。 */
export const REFUND_WINDOW_DAYS = 7;

/** 全额退款宽限期（天）。这几天内退全款，做为首购体验。 */
export const FULL_REFUND_GRACE_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 订单已用天数（含当天）：当天算 1 天，付款后立刻申请退款也是用了 1 天。 */
export function usedDaysOf(paidAt: Date, now: Date = new Date()): number {
  return Math.max(1, Math.floor((now.getTime() - paidAt.getTime()) / DAY_MS) + 1);
}

export interface RefundQuote {
  /** 是否可退 */
  eligible: boolean;
  /** 不可退时的原因（面向用户） */
  reason?: string;
  /** 应退金额（分），已取整 */
  refundCents: number;
  /** 已使用天数（含当天） */
  usedDays: number;
  /** 剩余天数 */
  remainingDays: number;
}

/**
 * 计算某笔订单此刻能退多少。
 *
 * 纯函数：只依赖入参，不读库、不看环境。这样退款金额可以被完整测试，
 * 也便于客服在不查系统的情况下手工核对。
 */
export function quoteRefund(input: {
  paidCents: number;
  totalDays: number;
  paidAt: Date;
  now?: Date;
}): RefundQuote {
  const now = input.now ?? new Date();
  const paidCents = Math.max(0, Math.floor(input.paidCents));
  const totalDays = Math.max(1, Math.floor(input.totalDays));

  const usedDays = usedDaysOf(input.paidAt, now);

  if (usedDays > REFUND_WINDOW_DAYS) {
    return {
      eligible: false,
      reason: `已超过 ${REFUND_WINDOW_DAYS} 天退款窗口`,
      refundCents: 0,
      usedDays,
      remainingDays: 0,
    };
  }

  // 前 3 天全额退
  if (usedDays <= FULL_REFUND_GRACE_DAYS) {
    return {
      eligible: true,
      refundCents: paidCents,
      usedDays,
      remainingDays: totalDays - usedDays,
    };
  }

  // 之后按未使用天数比例退
  const remainingDays = Math.max(0, totalDays - usedDays);
  const refundCents = Math.floor((paidCents * remainingDays) / totalDays);

  if (refundCents <= 0) {
    return {
      eligible: false,
      reason: "已使用的天数已覆盖全部服务期，无可退金额",
      refundCents: 0,
      usedDays,
      remainingDays: 0,
    };
  }

  return { eligible: true, refundCents, usedDays, remainingDays };
}

/**
 * 退款请求号。
 *
 * 支付宝的部分退款**必须**带唯一 out_request_no；但这里的“唯一”是
 * **每笔订单唯一**，不是“每次调用唯一”。同一个订单只允许退一次（退款后
 * 订单状态变为 refunded），因此请求号由订单号确定性生成：
 * 重试会复用同一个 out_request_no，支付宝按幂等处理，不会重复退款。
 * 用随机数会让每次重试都变成一笔新退款，正是要避免的事。
 */
export function buildRefundRequestNo(outTradeNo: string): string {
  return `rf_${outTradeNo}`;
}

/** 参与重算的一条订阅（只需要周期与 id）。 */
export interface StackedSubscriptionPeriod {
  id: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
}

/**
 * 退款后重算后续订阅行。
 *
 * 为什么需要：开通是**顺延**的——第二单从第一单的到期时间往后接
 * （见 lib/payment-service.ts 的 grantSubscriptionForPaidOrder）。
 * 退第一单时如果只把那行截断，第二单仍然按旧到期时间生效，
 * 用户就白拿了「第一单未使用的那些天」。
 *
 * 规则：被退订单未使用的天数（unusedDays）必须从后续行里扣掉，
 * 后续行整体前移同样天数，但**每行自己的时长不变**。
 * 只有承接了被退订单剩余天数的行才受影响（start ≤ 被退行的 end），
 * 之后与之无关的行保持原样。
 *
 * 纯函数：不读库、不看环境，便于测试与人工核对。
 */
export function planStackedShift(options: {
  refunded: StackedSubscriptionPeriod;
  /** 后续订阅行，按创建时间升序 */
  laterRows: StackedSubscriptionPeriod[];
  /** 被退订单未使用的天数 */
  unusedDays: number;
}): StackedSubscriptionPeriod[] {
  const shiftMs = Math.max(0, Math.floor(options.unusedDays)) * DAY_MS;
  if (shiftMs === 0) return [];

  const updates: StackedSubscriptionPeriod[] = [];

  // 后续行是一条**首尾相接的链**：第一行接在被退行的到期时间上，
  // 每一行的开始时间等于上一行的结束时间。链条在哪儿断掉，
  // 后面的行就与本次退款无关（不会被前移）。
  let chainEnd = options.refunded.currentPeriodEnd;

  for (const row of options.laterRows) {
    if (row.currentPeriodStart.getTime() > chainEnd.getTime()) break;

    const lengthMs = row.currentPeriodEnd.getTime() - row.currentPeriodStart.getTime();
    const newEnd = new Date(row.currentPeriodEnd.getTime() - shiftMs);
    const newStart = new Date(newEnd.getTime() - lengthMs);

    updates.push({
      id: row.id,
      currentPeriodStart: newStart,
      currentPeriodEnd: newEnd,
    });

    chainEnd = row.currentPeriodEnd;
  }

  return updates;
}
