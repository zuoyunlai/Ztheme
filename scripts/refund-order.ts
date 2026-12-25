/**
 * 订单退款（人工确认后执行）。
 *
 * 不做自动退款是刻意的：现在是个体收款 + 支付宝收银台，没有工单系统与风控，
 * 自动退款逻辑一旦有洞被刷一次就是真金白银。所以流程是：
 *
 *   1. 先看能退多少（只算不退）
 *      tsx scripts/refund-order.ts --order <outTradeNo>
 *
 *   2. 确认后用同一个订单号执行
 *      tsx scripts/refund-order.ts --order <outTradeNo> --confirm
 *
 * 退款规则见 lib/refund-policy.ts：7 天窗口内，前 3 天全退，
 * 之后按未使用天数比例退。
 */
import { previewRefund, refundPaidOrder } from "../lib/refund-service";
import { createArgv } from "./lib/argv.mjs";
import { openCliDatabase } from "./lib/cli-db";

const { has, valueOf } = createArgv();

function arg(name: string): string | null {
  const value = valueOf(`--${name}`);
  return value && !value.startsWith("--") ? value : null;
}

async function main() {
  const outTradeNo = arg("order");
  const confirmed = has("--confirm");

  if (!outTradeNo) {
    console.error("用法：tsx scripts/refund-order.ts --order <outTradeNo> [--confirm]");
    process.exit(2);
  }

  const handle = await openCliDatabase(process.env.DATABASE_URL);
  try {
    if (!confirmed) {
      const quote = await previewRefund({ outTradeNo });
      if (!quote) {
        console.error("订单不存在，或不是「已支付」状态，无法退款");
        process.exit(1);
      }
      console.log("订单：", outTradeNo);
      console.log("已使用：", quote.usedDays, "天");
      console.log("剩余：", quote.remainingDays, "天");
      console.log("可退：", (quote.refundCents / 100).toFixed(2), "元");
      if (!quote.eligible) {
        console.error("不可退款：", quote.reason);
        process.exit(1);
      }
      console.log("\n这是预演，未做任何事。确认后加 --confirm 执行。");
      return;
    }

    const result = await refundPaidOrder({ outTradeNo });
    switch (result.status) {
      case "refunded":
        console.log(
          `已退款 ${(result.refundCents / 100).toFixed(2)} 元（请求号 ${result.outRequestNo}）`
        );
        break;
      case "already_refunded":
        console.log(`该订单已退过款：${(result.refundCents / 100).toFixed(2)} 元`);
        break;
      case "not_eligible":
        console.error("不可退款：", result.reason);
        process.exit(1);
        break;
      case "not_paid":
        console.error("订单不是「已支付」状态");
        process.exit(1);
        break;
      case "not_found":
        console.error("订单不存在");
        process.exit(1);
        break;
      case "gateway_failed":
        console.error("支付宝退款失败：", result.detail);
        console.error("服务已尝试查询真实退款结果；如仍不确定，请人工核对后再处理。");
        process.exit(1);
        break;
      case "db_conflict":
        console.error("退款结果不确定或落库冲突：", result.detail);
        console.error("请先人工核对支付宝退款状态，不要再次发起退款。");
        process.exit(1);
        break;
    }
  } finally {
    await handle.close();
  }
}

main().catch((error) => {
  console.error("退款失败：", error);
  process.exit(1);
});
