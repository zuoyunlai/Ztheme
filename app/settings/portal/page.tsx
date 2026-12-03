import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getAllTimeRequestCount, getUsageWindowStartDay } from "@/lib/ai-usage-core";
import { aiFeatureTier, type AiFeature } from "@/lib/ai/features";
import { PRO_PACK_DAYS } from "@/lib/constants";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { formatDate } from "@/utils/format-date";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { and, count, eq, gte, ne, sql } from "drizzle-orm";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "管理订阅",
};

export default async function SubscriptionPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const { order } = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  const userId = session?.user.id;

  if (!userId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">管理订阅</h1>
        <p className="text-muted-foreground text-sm">请先登录后查看你的订阅信息。</p>
      </div>
    );
  }

  // 与订阅校验共用同一条判定口径（含到期回收），避免这里和 API 判断不一致
  const snapshot = await getEntitlementSnapshot(userId);

  // 「累计 AI 请求」= 全部请求数（不含失败退还的调用），与用量页口径一致
  const requestCount = await getAllTimeRequestCount(userId);

  const thirtyDaysAgo = getUsageWindowStartDay(30).toString();
  const modelUsage = await db
    .select({
      modelId: aiUsage.modelId,
      requests: count(),
      promptTokens: sql<string>`coalesce(sum((${aiUsage.promptTokens})::int), 0)`,
      completionTokens: sql<string>`coalesce(sum((${aiUsage.completionTokens})::int), 0)`,
    })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.userId, userId),
        gte(aiUsage.daysSinceEpoch, thirtyDaysAgo),
        // refunded = 服务端失败并已退还额度的调用，不算用户发起的请求
        ne(aiUsage.tier, "refunded")
      )
    )
    .groupBy(aiUsage.modelId);

  const isPro = snapshot.tier === "pro";
  // 额度按功能分档：已用与剩余必须取同一档，否则会出现「已用 2 次、剩 1 次、共 3 次」
  // 这种自相矛盾的展示（曾经把全功能加总当成生成已用）。
  const generateQuota = snapshot.freeAiByFeature["generate-theme"];
  const remaining = isPro ? null : generateQuota.remaining;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">管理订阅</h1>
        <p className="text-muted-foreground text-sm">
          这里显示你当前的套餐状态与使用量。专业版为 {PRO_PACK_DAYS} 天时长包，一次购买、不自动续费。
        </p>
      </div>

      {order && !isPro && (
        <div className="bg-muted/30 text-muted-foreground rounded-lg border px-4 py-3 text-sm">
          订单 {order}：支付结果以支付宝异步通知为准，到账后刷新本页即可看到专业版。
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            当前套餐
            <Badge variant={isPro ? "default" : "secondary"}>{isPro ? "专业版" : "免费版"}</Badge>
          </CardTitle>
          <CardDescription>
            {isPro
              ? "AI 生成主题不限次数。"
              : `AI 生成主题共 ${generateQuota.limit} 次免费额度，已用 ${generateQuota.used} 次。`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">状态</span>
            <span>{isPro ? "生效中" : "未订阅"}</span>
          </div>
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">当前周期结束</span>
            <span>
              {snapshot.currentPeriodEnd ? formatDate(snapshot.currentPeriodEnd) : "—"}
            </span>
          </div>
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">到期后</span>
            <span>{isPro ? "到期后回到免费版额度" : "保持免费版"}</span>
          </div>
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">累计 AI 请求</span>
            <span>{requestCount}</span>
          </div>
          <div className="flex justify-between py-2">
            <span className="text-muted-foreground">剩余 AI 次数</span>
            <span>{remaining === null ? "不限" : remaining}</span>
          </div>

          {/* 按功能分档的额度明细：不同功能的额度互相独立，必须分开列 */}
          {!isPro ? (
            <div className="border-t pt-2">
              <p className="text-muted-foreground mb-1 text-xs">各功能免费额度</p>
              {(
                Object.entries(snapshot.freeAiByFeature) as [
                  AiFeature,
                  { used: number; limit: number; remaining: number },
                ][]
              ).map(([feature, quota]) => (
                <div
                  key={feature}
                  className="flex justify-between border-b py-1 text-xs last:border-b-0"
                >
                  <span className="text-muted-foreground">
                    {feature === "generate-theme" ? "生成主题" : feature}
                    <span className="ml-1 opacity-60">
                      （{aiFeatureTier(feature) === "generate" ? "生成档" : "辅助档"}）
                    </span>
                  </span>
                  <span>
                    {quota.used} / {quota.limit}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>近 30 天 AI 用量</CardTitle>
          <CardDescription>
            按模型汇总请求与词元。请求在进入生成前计数，主动中断时词元可能尚未回填。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {modelUsage.length === 0 ? (
            <p className="text-muted-foreground text-sm">近 30 天还没有 AI 请求。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-left">
                    <th className="py-2 pr-4 font-medium">模型</th>
                    <th className="px-4 py-2 text-right font-medium">请求</th>
                    <th className="px-4 py-2 text-right font-medium">输入词元</th>
                    <th className="px-4 py-2 text-right font-medium">输出词元</th>
                    <th className="py-2 pl-4 text-right font-medium">总词元</th>
                  </tr>
                </thead>
                <tbody>
                  {modelUsage.map((row) => {
                    const promptTokens = Number(row.promptTokens);
                    const completionTokens = Number(row.completionTokens);
                    return (
                      <tr key={row.modelId} className="border-b last:border-0">
                        <td className="py-2 pr-4">
                          <code className="break-all text-xs">{row.modelId}</code>
                        </td>
                        <td className="px-4 py-2 text-right">{Number(row.requests).toLocaleString("zh-CN")}</td>
                        <td className="px-4 py-2 text-right">{promptTokens.toLocaleString("zh-CN")}</td>
                        <td className="px-4 py-2 text-right">{completionTokens.toLocaleString("zh-CN")}</td>
                        <td className="py-2 pl-4 text-right">
                          {(promptTokens + completionTokens).toLocaleString("zh-CN")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
