import assert from "node:assert/strict";
import test from "node:test";

import {
  FULL_REFUND_GRACE_DAYS,
  REFUND_WINDOW_DAYS,
  buildRefundRequestNo,
  quoteRefund,
} from "../lib/refund-policy";

const DAY = 24 * 60 * 60 * 1000;
const PAID = new Date("2026-12-01T00:00:00Z");
const at = (days: number) => new Date(PAID.getTime() + days * DAY);

/**
 * 退款按**未使用天数比例**，不是「固定扣 40%」。
 *
 * 当初的「7 天内退 60%」被否掉了：付 ¥30 用 3 天只拿回 ¥18，
 * 等于这 3 天收了 ¥12（正常 ¥1/天），从用户视角是罚金而不是结算。
 */
test("前 3 天全额退（首购体验）", () => {
  for (const days of [0, 1, 2]) {
    const quote = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: at(days) });
    assert.equal(quote.eligible, true, `第 ${days} 天`);
    assert.equal(quote.refundCents, 3000, `第 ${days} 天应全退`);
  }
  assert.equal(FULL_REFUND_GRACE_DAYS, 3);
});

test("第 4–7 天按未使用天数比例退", () => {
  // 用 4 天 → 剩 26 天 → 3000 * 26 / 30 = 2600
  const d4 = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: at(3) });
  assert.equal(d4.usedDays, 4);
  assert.equal(d4.remainingDays, 26);
  assert.equal(d4.refundCents, 2600);

  // 用 7 天 → 剩 23 天 → 2300
  const d7 = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: at(6) });
  assert.equal(d7.usedDays, 7);
  assert.equal(d7.refundCents, 2300);
});

test("超过 7 天窗口不再接受退款", () => {
  const d8 = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: at(7) });
  assert.equal(d8.eligible, false);
  assert.equal(d8.refundCents, 0);
  assert.match(d8.reason ?? "", /7 天/);
  assert.equal(REFUND_WINDOW_DAYS, 7);

  const d20 = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: at(19) });
  assert.equal(d20.eligible, false);
  assert.equal(d20.refundCents, 0);
});

test("当天购买当天退：算 1 天，仍全额退", () => {
  const quote = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: PAID });
  assert.equal(quote.usedDays, 1);
  assert.equal(quote.refundCents, 3000);
});

test("退款金额取整不会超过原价", () => {
  const quote = quoteRefund({ paidCents: 3000, totalDays: 30, paidAt: PAID, now: at(3) });
  assert.ok(quote.refundCents <= 3000);
  assert.equal(Number.isInteger(quote.refundCents), true);

  // 奇数金额也不超发
  const odd = quoteRefund({ paidCents: 999, totalDays: 30, paidAt: PAID, now: at(3) });
  assert.ok(odd.refundCents <= 999);
});

test("退款请求号唯一：同一订单多次退款不会撞号", () => {
  const a = buildRefundRequestNo("ORDER1", PAID);
  const b = buildRefundRequestNo("ORDER1", PAID);
  assert.notEqual(a, b, "同一毫秒也必须不同，否则支付宝会当成重复请求");
  assert.ok(a.startsWith("rf_ORDER1_"));
  // 长度在支付宝限制内（64 字符）
  assert.ok(a.length < 64);
});
