import assert from "node:assert/strict";
import test from "node:test";

import {
  FULL_REFUND_GRACE_DAYS,
  REFUND_WINDOW_DAYS,
  buildRefundRequestNo,
  planStackedShift,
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

/**
 * 叠加订阅的退款重算。
 *
 * 开通是顺延的：B 从 A 的到期时间往后接。退 A 时如果只把 A 截断，
 * B 仍然按旧到期时间生效，用户就白拿了 A 没用的那些天。
 */
test("退旧单时后续叠加行整体前移同样天数，各行时长不变", () => {
  const refunded = {
    id: "alipay_A",
    currentPeriodStart: at(0),
    currentPeriodEnd: at(30),
  };
  const later = [{ id: "alipay_B", currentPeriodStart: at(30), currentPeriodEnd: at(60) }];

  // 第 5 天退款：A 未使用 25 天 → B 整体前移 25 天（30..60 → 5..35）
  const shift = planStackedShift({ refunded, laterRows: later, unusedDays: 25 });
  assert.equal(shift.length, 1);
  assert.equal(shift[0].currentPeriodStart.getTime(), at(5).getTime());
  assert.equal(shift[0].currentPeriodEnd.getTime(), at(35).getTime());
});

test("叠加两单时两行一起前移，且行与行仍然首尾相接", () => {
  const refunded = {
    id: "alipay_A",
    currentPeriodStart: at(0),
    currentPeriodEnd: at(30),
  };
  const later = [
    { id: "alipay_B", currentPeriodStart: at(30), currentPeriodEnd: at(60) },
    { id: "alipay_C", currentPeriodStart: at(60), currentPeriodEnd: at(90) },
  ];

  const shift = planStackedShift({ refunded, laterRows: later, unusedDays: 26 });
  assert.equal(shift.length, 2);
  assert.equal(shift[0].currentPeriodStart.getTime(), at(4).getTime());
  assert.equal(shift[0].currentPeriodEnd.getTime(), at(34).getTime());
  assert.equal(shift[1].currentPeriodStart.getTime(), at(34).getTime());
  assert.equal(shift[1].currentPeriodEnd.getTime(), at(64).getTime());
});

test("没有承接关系的行不受退款影响", () => {
  const refunded = {
    id: "alipay_A",
    currentPeriodStart: at(0),
    currentPeriodEnd: at(30),
  };
  // 这行从第 40 天才开始，与 A 没有重叠
  const later = [{ id: "alipay_X", currentPeriodStart: at(40), currentPeriodEnd: at(70) }];

  const shift = planStackedShift({ refunded, laterRows: later, unusedDays: 25 });
  assert.equal(shift.length, 0);
});

test("未使用的天数为 0 时不动任何行", () => {
  const refunded = {
    id: "alipay_A",
    currentPeriodStart: at(0),
    currentPeriodEnd: at(30),
  };
  const later = [{ id: "alipay_B", currentPeriodStart: at(30), currentPeriodEnd: at(60) }];

  const shift = planStackedShift({ refunded, laterRows: later, unusedDays: 0 });
  assert.equal(shift.length, 0);
});
