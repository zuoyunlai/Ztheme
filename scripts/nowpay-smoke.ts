import { config } from "dotenv";

config({ path: ".env.local" });

/**
 * 即刻收积分包配置自检（只读：charge.query + 可选 quota.query）。
 *
 * 用法：
 *   npm run nowpay:smoke
 *   npm run nowpay:smoke -- --user <应用内用户ID>
 *
 * 不会创建购买链接、不会核销积分；真实购买与核销请走站点界面做小额联调。
 */
async function main() {
  const args = process.argv.slice(2);
  const userFlag = args.indexOf("--user");
  const userId = userFlag >= 0 ? args[userFlag + 1]?.trim() : undefined;

  const [{ getNowpayProductId, isNowpayConfigured, resolveNowpayCallbackUrl }, { getNowpayProductState, getNowpayQuota }] =
    await Promise.all([import("../lib/nowpay/config"), import("../lib/nowpay/service")]);

  console.log("商品 ID：", getNowpayProductId());
  console.log(
    "网关：",
    process.env.ALIPAY_GATEWAY?.trim() || "https://openapi.alipay.com/gateway.do"
  );
  if (!isNowpayConfigured()) {
    console.error(
      "未配置 ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY：请写入本地 .env.local 后重试。"
    );
    process.exitCode = 1;
    return;
  }
  console.log(
    "callback_url：",
    resolveNowpayCallbackUrl() ??
      "（当前站点不是 HTTPS，创单时不传 callback_url；到账后可在定价页手动刷新）"
  );

  const product = await getNowpayProductState();
  if (!product.ok) {
    console.error(
      `charge.query 失败：${product.error ?? "未知错误"}${product.subCode ? ` (${product.subCode})` : ""}`
    );
    if (product.diagnostic) console.error(`诊断：${product.diagnostic}`);
    process.exitCode = 1;
    return;
  }
  console.log("capability_status：", product.capabilityStatus);
  console.log("billing_mode：", product.billingMode, " quota_unit：", product.quotaUnit);
  console.log("product_name：", product.productName ?? "—");
  console.log("可新购：", product.enabled ? "是" : "否");
  if (product.chargingOptions.length === 0) {
    console.log("档位：无");
  } else {
    console.log("档位：");
    for (const option of product.chargingOptions) {
      console.log(
        `  - ${option.displayName}  ${option.quotaAmount} 积分  ¥${option.price}  sku=${option.skuId}`
      );
    }
  }

  if (userId) {
    const quota = await getNowpayQuota(userId);
    if (!quota.ok) {
      console.error(
        `quota.query 失败：${quota.error}${quota.subCode ? ` (${quota.subCode})` : ""}`
      );
      if (quota.diagnostic) console.error(`诊断：${quota.diagnostic}`);
      process.exitCode = 1;
    } else {
      console.log(
        `余额（${userId}）：剩余 ${quota.quota.remaining} 积分（total ${quota.quota.total} / used ${quota.quota.used}，截至 ${quota.quota.asOfTime || "—"}）`
      );
    }
  } else {
    console.log("（加 -- --user <应用内用户ID> 可顺带验证 quota.query）");
  }

  if (!product.enabled) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
