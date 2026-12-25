import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { and, eq } from "drizzle-orm";

import { resetDbForTests } from "../db";
import {
  aiFeatureQuota,
  aiUsage,
  nowpayConsumption,
  nowpayPurchase,
  subscription,
  user,
} from "../db/schema";
import { DEFAULT_NOWPAY_PRODUCT_ID } from "../lib/nowpay/config";
import {
  NOWPAY_METHODS,
  setNowpayGatewayForTests,
  type NowpayGateway,
} from "../lib/nowpay/gateway";
import {
  classifyVerifyOutcome,
  describeProductUnavailable,
  type NowpayRaw,
} from "../lib/nowpay/types";

/**
 * 即刻收直连积分包的计费单元测试。
 *
 * 全部走注入的假网关 + 真实 PGlite：验证「先免费后积分」、核销状态机、
 * 待确认保留原请求号、失败补偿与购买入口落库。真实签名与网络由联调脚本负责。
 */

let client: PGlite;
let database: ReturnType<typeof drizzle>;

const SAVED_ENV: Record<string, string | undefined> = {};
const ENV_KEYS = [
  "ALIPAY_APP_ID",
  "ALIPAY_PRIVATE_KEY",
  "ALIPAY_PUBLIC_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "NOWPAY_PRODUCT_ID",
  "NOWPAY_CALLBACK_URL",
] as const;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);

  for (const key of ENV_KEYS) SAVED_ENV[key] = process.env[key];
  process.env.ALIPAY_APP_ID = "test-app-id";
  process.env.ALIPAY_PRIVATE_KEY = "test-private-key";
  process.env.ALIPAY_PUBLIC_KEY = "test-public-key";
  process.env.NEXT_PUBLIC_SITE_URL = "https://ztheme.test";
  delete process.env.NOWPAY_PRODUCT_ID;
  delete process.env.NOWPAY_CALLBACK_URL;
});

after(async () => {
  setNowpayGatewayForTests(null);
  for (const key of ENV_KEYS) {
    if (SAVED_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = SAVED_ENV[key];
  }
  resetDbForTests(null);
  await client.close();
});

async function seedUser(id: string) {
  const now = new Date();
  await database
    .insert(user)
    .values({
      id,
      name: id,
      email: `${id}@example.test`,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

async function seedUsedFreeQuota(userId: string, feature: string, used: number) {
  await database.insert(aiFeatureQuota).values({
    userId,
    feature,
    used,
    updatedAt: new Date(),
  });
}

type Call = { method: string; biz: Record<string, unknown> };

function makeGateway(
  handler: (method: string, biz: Record<string, unknown>) => NowpayRaw | Promise<NowpayRaw>
): { gateway: NowpayGateway; calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    gateway: {
      async call(method, biz) {
        calls.push({ method, biz });
        return await handler(method, biz);
      },
    },
  };
}

function chargeOk(overrides: NowpayRaw = {}): NowpayRaw {
  return {
    code: "10000",
    msg: "Success",
    capabilityStatus: "ENABLED",
    productName: "Ztheme AI 积分包",
    billingMode: "QUANTITY",
    quotaUnit: "POINT",
    chargingOptions: [
      { skuId: "sku-500", displayName: "500 积分包", price: "39.00", quotaAmount: 500 },
      { skuId: "sku-100", displayName: "100 积分包", price: "9.90", quotaAmount: 100 },
    ],
    ...overrides,
  };
}

test("判型：只有 code=10000 且 SUCCEEDED 才算核销成功", () => {
  assert.deepEqual(
    classifyVerifyOutcome({
      code: "10000",
      consumeStatus: "SUCCEEDED",
      consumed: 10,
      remaining: 90,
      quotaUnit: "POINT",
    }),
    { kind: "succeeded", consumed: 10, remaining: 90, quotaUnit: "POINT" }
  );
  assert.equal(classifyVerifyOutcome({ code: "10000", consumeStatus: "PROCESSING" }).kind, "processing");
  assert.deepEqual(classifyVerifyOutcome({ code: "10000", consumeStatus: "FAILED" }), {
    kind: "failed",
    reason: "rejected",
    subCode: undefined,
  });
  assert.deepEqual(
    classifyVerifyOutcome({ code: "40004", subCode: "NOW_PAY_QUOTA_INSUFFICIENT" }),
    { kind: "failed", reason: "insufficient", subCode: "NOW_PAY_QUOTA_INSUFFICIENT" }
  );
  // 业务错误、系统错误、超时、缺实扣量都不能当作成功
  assert.equal(classifyVerifyOutcome({ code: "20000", subCode: "SYSTEM_ERROR" }).kind, "unknown");
  assert.equal(classifyVerifyOutcome({ code: "10000", consumeStatus: "SUCCEEDED" }).kind, "unknown");
  assert.equal(classifyVerifyOutcome({ transportError: "AlipayRequestError" }).kind, "unknown");
  // 兼容 snake_case 原始响应
  assert.equal(
    classifyVerifyOutcome({ code: "10000", consume_status: "SUCCEEDED", consumed: 1, remaining: 9 })
      .kind,
    "succeeded"
  );
});

test("商品与余额：按接口值读取、档位排序、失败不冒充零余额", async () => {
  const { gateway, calls } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.chargeQuery) return chargeOk();
    if (method === NOWPAY_METHODS.quotaQuery) {
      return {
        code: "10000",
        quotaUnit: "POINT",
        total: 100,
        used: 30,
        remaining: 70,
        asOfTime: "2026-12-25 20:00:00",
      };
    }
    throw new Error("unexpected method");
  });

  const { getNowpayProductState, getNowpayQuota } = await import("../lib/nowpay/service");
  const state = await getNowpayProductState({ gateway });
  assert.equal(state.configured, true);
  assert.equal(state.ok, true);
  assert.equal(state.enabled, true);
  assert.deepEqual(state.chargingOptions.map((option) => option.skuId), ["sku-100", "sku-500"]);
  assert.equal(calls[0]?.biz.out_product_id, DEFAULT_NOWPAY_PRODUCT_ID);

  const quota = await getNowpayQuota("quota-user", { gateway });
  assert.equal(quota.ok, true);
  if (quota.ok) {
    assert.equal(quota.quota.remaining, 70);
    assert.equal(quota.quota.asOfTime, "2026-12-25 20:00:00");
  }

  // 查询失败不能返回 0 余额
  const failing = makeGateway(() => ({ code: "20000", subCode: "SYSTEM_ERROR" }));
  const failed = await getNowpayQuota("quota-user", { gateway: failing.gateway });
  assert.equal(failed.ok, false);

  // 审核中即使有档位也不能购买
  const pending = await getNowpayProductState({
    gateway: makeGateway(() => chargeOk({ capabilityStatus: "PENDING" })).gateway,
  });
  assert.equal(pending.ok, true);
  assert.equal(pending.enabled, false);
  assert.equal(describeProductUnavailable(pending), "商品正在审核，通过后即可购买。");

  // 不是积分包模式同样禁用
  const wrongUnit = await getNowpayProductState({
    gateway: makeGateway(() => chargeOk({ quotaUnit: "COUNT" })).gateway,
  });
  assert.equal(wrongUnit.enabled, false);
});

test("购买入口：校验档位、落库请求号、原样返回链接并带 HTTPS callback", async () => {
  await seedUser("purchase-user");
  const { gateway, calls } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.chargeQuery) return chargeOk();
    if (method === NOWPAY_METHODS.purchaseCreate) {
      return {
        code: "10000",
        msg: "Success",
        purchaseUrl: "alipays://platformapi/startapp?appId=1&page=test",
        purchaseQrCode: "https://mobilecodec.alipay.com/show.htm?code=test",
        expireTime: "2026-12-26 10:30:00",
      };
    }
    throw new Error("unexpected method");
  });

  const { createNowpayPurchase } = await import("../lib/nowpay/service");

  const invalid = await createNowpayPurchase(
    { userId: "purchase-user", skuId: "sku-missing" },
    { gateway }
  );
  assert.equal(invalid.ok, false);
  if (!invalid.ok) assert.equal(invalid.reason, "invalid_sku");
  assert.equal(
    calls.filter((call) => call.method === NOWPAY_METHODS.purchaseCreate).length,
    0,
    "档位无效时不得调用 purchase.create"
  );

  const result = await createNowpayPurchase(
    { userId: "purchase-user", skuId: "sku-100" },
    { gateway }
  );
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.purchaseUrl, "alipays://platformapi/startapp?appId=1&page=test");
  assert.equal(result.expireTime, "2026-12-26 10:30:00");

  const purchaseCall = calls.find((call) => call.method === NOWPAY_METHODS.purchaseCreate);
  assert.ok(purchaseCall);
  assert.equal(purchaseCall.biz.out_product_id, DEFAULT_NOWPAY_PRODUCT_ID);
  assert.equal(purchaseCall.biz.external_buyer_id, "purchase-user");
  assert.equal(purchaseCall.biz.sku_id, "sku-100");
  assert.equal(purchaseCall.biz.callback_url, "https://ztheme.test/pricing?nowpay=return");

  const [row] = await database
    .select()
    .from(nowpayPurchase)
    .where(eq(nowpayPurchase.id, result.outRequestNo));
  assert.equal(row?.status, "ready");
  assert.equal(row?.buyerId, "purchase-user");
  assert.equal(row?.purchaseUrl, result.purchaseUrl);
  assert.equal(row?.skuId, "sku-100");
});

test("购买入口传输失败：同一请求号与原参数重试一次", async () => {
  await seedUser("purchase-retry");
  let purchaseAttempts = 0;
  const { gateway, calls } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.chargeQuery) return chargeOk();
    if (method === NOWPAY_METHODS.purchaseCreate) {
      purchaseAttempts += 1;
      if (purchaseAttempts === 1) return { transportError: "AlipayRequestError" };
      return {
        code: "10000",
        purchaseUrl: "alipays://retry-ok",
        purchaseQrCode: "https://qr.retry",
        expireTime: "2026-12-26 10:30:00",
      };
    }
    throw new Error("unexpected method");
  });

  const { createNowpayPurchase } = await import("../lib/nowpay/service");
  const result = await createNowpayPurchase(
    { userId: "purchase-retry", skuId: "sku-100" },
    { gateway }
  );
  assert.equal(result.ok, true);

  const purchaseCalls = calls.filter((call) => call.method === NOWPAY_METHODS.purchaseCreate);
  assert.equal(purchaseCalls.length, 2);
  assert.deepEqual(purchaseCalls[0]?.biz, purchaseCalls[1]?.biz);
});

test("购买入口响应校验：拒绝不受控的链接与二维码协议", async () => {
  await seedUser("purchase-unsafe");
  const { gateway } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.chargeQuery) return chargeOk();
    if (method === NOWPAY_METHODS.purchaseCreate) {
      return {
        code: "10000",
        purchaseUrl: "javascript:alert(1)",
        purchaseQrCode: "http://insecure.example/qr",
        expireTime: "2026-12-26 10:30:00",
      };
    }
    throw new Error("unexpected method");
  });

  const { createNowpayPurchase } = await import("../lib/nowpay/service");
  const result = await createNowpayPurchase(
    { userId: "purchase-unsafe", skuId: "sku-100" },
    { gateway }
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "upstream_error");
    assert.ok(result.outRequestNo);
    const [row] = await database
      .select()
      .from(nowpayPurchase)
      .where(eq(nowpayPurchase.id, result.outRequestNo));
    assert.equal(row?.status, "unknown");
    assert.equal(row?.purchaseUrl ?? null, null);
  }
});

test("AI 计费：免费额度先用完，再按积分核销；失败按同功能一次免费额度补偿", async () => {
  const { chargeAiRequest } = await import("../lib/ai/route-guard");

  // 1) 免费优先：新用户连续 3 次生成都走免费，不碰积分网关
  await seedUser("charge-free");
  const blockedGateway = makeGateway(() => {
    throw new Error("免费额度未用完时不应调用积分接口");
  });
  setNowpayGatewayForTests(blockedGateway.gateway);
  for (let i = 0; i < 3; i += 1) {
    const usage = await chargeAiRequest("charge-free", false, "model-free", "generate-theme");
    assert.equal(usage.tier, "free");
  }
  assert.equal(blockedGateway.calls.length, 0);

  // 2) 第 4 次：免费额度耗尽 → quota.verify 核销 10 积分
  await seedUser("charge-paid");
  await seedUsedFreeQuota("charge-paid", "generate-theme", 3);
  const { gateway, calls } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.quotaVerify) {
      return {
        code: "10000",
        consumeStatus: "SUCCEEDED",
        consumed: 10,
        remaining: 90,
        quotaUnit: "POINT",
      };
    }
    throw new Error(`unexpected method ${method}`);
  });
  setNowpayGatewayForTests(gateway);

  const paidUsage = await chargeAiRequest("charge-paid", false, "model-paid", "generate-theme");
  assert.equal(paidUsage.tier, "points");

  const verifyCall = calls.find((call) => call.method === NOWPAY_METHODS.quotaVerify);
  assert.ok(verifyCall);
  assert.equal(verifyCall.biz.out_product_id, DEFAULT_NOWPAY_PRODUCT_ID);
  assert.equal(verifyCall.biz.external_buyer_id, "charge-paid");
  assert.equal(verifyCall.biz.amount, 10);
  assert.equal(verifyCall.biz.consume_reason, "Ztheme AI：生成主题");
  assert.match(String(verifyCall.biz.out_request_no), /^NPC/);

  const [consumption] = await database
    .select()
    .from(nowpayConsumption)
    .where(eq(nowpayConsumption.userId, "charge-paid"));
  assert.equal(consumption?.status, "succeeded");
  assert.equal(consumption?.amount, 10);
  assert.equal(consumption?.consumed, 10);
  assert.equal(consumption?.remainingAfter, 90);
  assert.equal(consumption?.aiUsageId, paidUsage.id);
  assert.equal(consumption?.id, verifyCall.biz.out_request_no);

  // 3) 服务失败 → refundAiUsage 把这次积分折算成同功能一次免费额度并标记已补偿
  const { refundAiUsage } = await import("../lib/ai-usage-core");
  assert.equal(await refundAiUsage("charge-paid", paidUsage.id), true);
  assert.equal(await refundAiUsage("charge-paid", paidUsage.id), false, "重复补偿必须幂等");

  const paidQuota = await database
    .select({ used: aiFeatureQuota.used })
    .from(aiFeatureQuota)
    .where(
      and(eq(aiFeatureQuota.userId, "charge-paid"), eq(aiFeatureQuota.feature, "generate-theme"))
    );
  assert.equal(paidQuota[0]?.used, 2, "补偿一次免费额度后已用从 3 降到 2");

  const [compensated] = await database
    .select()
    .from(nowpayConsumption)
    .where(eq(nowpayConsumption.id, consumption!.id));
  assert.ok(compensated?.compensatedAt, "核销流水应标记补偿时间");

  const [refundedRow] = await database
    .select()
    .from(aiUsage)
    .where(eq(aiUsage.id, paidUsage.id));
  assert.equal(refundedRow?.tier, "refunded");

  // 4) 下一次调用先用掉补偿回来的免费额度，而不是继续扣积分
  const afterCompensation = await chargeAiRequest(
    "charge-paid",
    false,
    "model-paid",
    "generate-theme"
  );
  assert.equal(afterCompensation.tier, "free");
});

test("积分不足：402 语义，流水落 failed，不算成功也不动免费计数", async () => {
  await seedUser("charge-poor");
  await seedUsedFreeQuota("charge-poor", "derive-brand", 1);
  const { gateway } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.quotaVerify) {
      return { code: "40004", msg: "Business Failed", subCode: "NOW_PAY_QUOTA_INSUFFICIENT", subMsg: "额度不足" };
    }
    throw new Error("unexpected method");
  });
  setNowpayGatewayForTests(gateway);

  const { chargeAiRequest } = await import("../lib/ai/route-guard");
  await assert.rejects(
    chargeAiRequest("charge-poor", false, "model", "derive-brand"),
    (error: unknown) => {
      const err = error as Error & {
        data?: { reason?: string; requiredPoints?: number };
      };
      assert.equal(err.name, "SubscriptionRequiredError");
      assert.equal(err.data?.reason, "points_insufficient");
      assert.equal(err.data?.requiredPoints, 1);
      assert.ok(err.message.includes("定价页"));
      return true;
    }
  );

  const rows = await database
    .select()
    .from(nowpayConsumption)
    .where(eq(nowpayConsumption.userId, "charge-poor"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.status, "failed");
  assert.equal(rows[0]?.lastErrorCode, "NOW_PAY_QUOTA_INSUFFICIENT");

  const pointsUsage = await database
    .select()
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, "charge-poor"), eq(aiUsage.tier, "points")));
  assert.equal(pointsUsage.length, 0);
});

test("核销处理中：用原请求号 quota.refresh 直到 SUCCEEDED", async () => {
  await seedUser("charge-refresh");
  await seedUsedFreeQuota("charge-refresh", "enhance-prompt", 1);
  const { gateway, calls } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.quotaVerify) {
      return { code: "10000", consumeStatus: "PROCESSING", quotaUnit: "POINT" };
    }
    if (method === NOWPAY_METHODS.quotaRefresh) {
      return { code: "10000", consumeStatus: "SUCCEEDED", consumed: 1, remaining: 49 };
    }
    throw new Error("unexpected method");
  });
  setNowpayGatewayForTests(gateway);

  const { chargeAiFeatureWithPoints } = await import("../lib/nowpay/consume");
  const usage = await chargeAiFeatureWithPoints(
    { userId: "charge-refresh", feature: "enhance-prompt", modelId: "model" },
    { gateway, refreshAttempts: 2, refreshDelayMs: 0 }
  );
  assert.equal(usage.tier, "points");

  const verifyCall = calls.find((call) => call.method === NOWPAY_METHODS.quotaVerify);
  const refreshCall = calls.find((call) => call.method === NOWPAY_METHODS.quotaRefresh);
  assert.ok(verifyCall);
  assert.ok(refreshCall);
  assert.equal(refreshCall.biz.out_request_no, verifyCall.biz.out_request_no);
  assert.equal(refreshCall.biz.out_product_id, DEFAULT_NOWPAY_PRODUCT_ID);
  assert.equal(refreshCall.biz.external_buyer_id, "charge-refresh");
  assert.equal("amount" in refreshCall.biz, false, "refresh 不重复传 amount");
  assert.equal("consume_reason" in refreshCall.biz, false, "refresh 不重复传 consume_reason");
});

test("核销结果未知：保留 pending 与原请求号，返回 503 待确认语义", async () => {
  await seedUser("charge-pending");
  await seedUsedFreeQuota("charge-pending", "audit-explain", 1);
  const { gateway, calls } = makeGateway((method) => {
    if (method === NOWPAY_METHODS.quotaVerify) {
      return { transportError: "AlipayRequestError" };
    }
    if (method === NOWPAY_METHODS.quotaRefresh) {
      return { code: "20000", subCode: "SYSTEM_ERROR" };
    }
    throw new Error("unexpected method");
  });

  const { chargeAiFeatureWithPoints } = await import("../lib/nowpay/consume");
  await assert.rejects(
    chargeAiFeatureWithPoints(
      { userId: "charge-pending", feature: "audit-explain", modelId: "model" },
      { gateway, refreshAttempts: 2, refreshDelayMs: 0 }
    ),
    (error: unknown) => {
      const err = error as Error & { code?: string };
      assert.equal(err.name, "PointsChargeError");
      assert.equal(err.code, "POINTS_PENDING");
      return true;
    }
  );

  const rows = await database
    .select()
    .from(nowpayConsumption)
    .where(eq(nowpayConsumption.userId, "charge-pending"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.status, "pending");
  assert.equal(rows[0]?.aiUsageId, null);
  assert.equal(rows[0]?.attempts, 3, "1 次 verify + 2 次 refresh");
  assert.equal(calls.length, 3);
  assert.equal(calls[0]?.biz.out_request_no, calls[1]?.biz.out_request_no);
  assert.equal(calls[1]?.biz.out_request_no, calls[2]?.biz.out_request_no);

  const pointsUsage = await database
    .select()
    .from(aiUsage)
    .where(and(eq(aiUsage.userId, "charge-pending"), eq(aiUsage.tier, "points")));
  assert.equal(pointsUsage.length, 0);
});

test("对账：陈旧的 pending 核销确认成功后按一次免费额度补偿", async () => {
  await seedUser("charge-reconcile");
  await seedUsedFreeQuota("charge-reconcile", "generate-theme", 3);
  const old = new Date(Date.now() - 120_000);
  await database.insert(nowpayConsumption).values({
    id: "PENDING-OLD-REQUEST",
    userId: "charge-reconcile",
    buyerId: "charge-reconcile",
    productId: DEFAULT_NOWPAY_PRODUCT_ID,
    feature: "generate-theme",
    modelId: "old-model",
    amount: 10,
    reason: "Ztheme AI：生成主题",
    status: "pending",
    attempts: 1,
    createdAt: old,
    updatedAt: old,
  });

  const { gateway, calls } = makeGateway((method, biz) => {
    if (method === NOWPAY_METHODS.quotaRefresh && biz.out_request_no === "PENDING-OLD-REQUEST") {
      return { code: "10000", consumeStatus: "SUCCEEDED", consumed: 10, remaining: 40 };
    }
    if (method === NOWPAY_METHODS.quotaVerify) {
      return { code: "10000", consumeStatus: "SUCCEEDED", consumed: 10, remaining: 30 };
    }
    throw new Error(`unexpected method ${method}`);
  });
  setNowpayGatewayForTests(gateway);

  const { chargeAiRequest } = await import("../lib/ai/route-guard");
  const usage = await chargeAiRequest("charge-reconcile", false, "new-model", "generate-theme");
  assert.equal(usage.tier, "points");

  const [oldRow] = await database
    .select()
    .from(nowpayConsumption)
    .where(eq(nowpayConsumption.id, "PENDING-OLD-REQUEST"));
  assert.equal(oldRow?.status, "succeeded");
  assert.ok(oldRow?.compensatedAt, "旧核销从未交付，应标记已补偿");
  assert.ok(oldRow?.aiUsageId);
  const [oldUsage] = await database
    .select()
    .from(aiUsage)
    .where(eq(aiUsage.id, oldRow.aiUsageId!));
  assert.equal(oldUsage?.tier, "refunded");
  assert.equal(oldUsage?.feature, "generate-theme");

  // 补偿把旧记录折算成一次免费额度，随后新请求仍按积分成功核销
  const [quotaRow] = await database
    .select({ used: aiFeatureQuota.used })
    .from(aiFeatureQuota)
    .where(
      and(eq(aiFeatureQuota.userId, "charge-reconcile"), eq(aiFeatureQuota.feature, "generate-theme"))
    );
  assert.equal(quotaRow?.used, 2);
  assert.ok(calls.some((call) => call.method === NOWPAY_METHODS.quotaRefresh && call.biz.out_request_no === "PENDING-OLD-REQUEST"));
  assert.ok(calls.some((call) => call.method === NOWPAY_METHODS.quotaVerify));
});

test("历史专业版权益：不扣免费额度也不扣积分", async () => {
  await seedUser("legacy-pro");
  const now = new Date();
  await database.insert(subscription).values({
    id: "legacy-pro-sub",
    status: "active",
    currentPeriodStart: now,
    currentPeriodEnd: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000),
    startedAt: now,
    userId: "legacy-pro",
    createdAt: now,
  });

  const { gateway, calls } = makeGateway(() => {
    throw new Error("历史专业版不应调用积分接口");
  });
  setNowpayGatewayForTests(gateway);

  const { chargeAiRequest } = await import("../lib/ai/route-guard");
  const usage = await chargeAiRequest("legacy-pro", true, "model", "generate-theme");
  assert.equal(usage.tier, "pro");
  assert.equal(calls.length, 0);

  const quotaRows = await database
    .select()
    .from(aiFeatureQuota)
    .where(eq(aiFeatureQuota.userId, "legacy-pro"));
  assert.equal(quotaRows.length, 0);
});
