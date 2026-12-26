import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getAllTimeRequestCount,
  getModelUsageForUser,
  getUsageWindowStartDay,
} from "@/lib/ai-usage-core";
import {
  AI_FEATURE_LABELS,
  AI_FEATURE_POINT_COST,
  AI_FEATURE_QUOTA,
  type AiFeature,
} from "@/lib/ai/features";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import { getNowpayQuota, listRecentNowpayConsumptions } from "@/lib/nowpay/service";
import { getCurrentSession } from "@/lib/shared";
import { formatDate, formatNumber } from "@/utils/format-date";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "积分与用量",
};

const FEATURE_ORDER: AiFeature[] = [
  "generate-theme",
  "theme-extract",
  "enhance-prompt",
  "audit-explain",
  "suggest-tags",
  "derive-brand",
];

const CONSUMPTION_STATUS_LABEL: Record<string, string> = {
  succeeded: "已核销",
  failed: "未扣分",
  pending: "待确认",
};

function describeConsumption(row: {
  feature: string;
  status: string;
  amount: number;
  consumed: number | null;
  compensatedAt: Date | null;
}): string {
  const label = CONSUMPTION_STATUS_LABEL[row.status] ?? row.status;
  if (row.compensatedAt) return "已补偿";
  if (row.status === "succeeded") return `${label} ${row.consumed ?? row.amount} 积分`;
  if (row.status === "pending") return `${label}（原请求重试中）`;
  return label;
}

export default async function CreditsAndUsagePage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const { order } = await searchParams;
  const session = await getCurrentSession();
  const userId = session?.user.id;

  if (!userId) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">积分与用量</h1>
        <p className="text-muted-foreground text-sm">请先登录后查看你的积分余额与使用量。</p>
      </div>
    );
  }

  // 权益与免费额度共用 entitlements 的判定口径；付费积分余额以即刻收 quota.query 为准
  const [snapshot, quotaResult, requestCount, modelUsage, recentConsumptions] =
    await Promise.all([
      getEntitlementSnapshot(userId),
      getNowpayQuota(userId),
      getAllTimeRequestCount(userId),
      getModelUsageForUser(userId, getUsageWindowStartDay(30)),
      listRecentNowpayConsumptions(userId, 8),
    ]);

  const legacyPro = snapshot.tier === "pro";

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">积分与用量</h1>
        <p className="text-muted-foreground text-sm">
          查看你的免费额度、付费积分余额、核销记录与近 30 天 AI 用量。
        </p>
      </div>

      {order ? (
        <div className="bg-muted/30 text-muted-foreground rounded-lg border-[length:var(--border-width)] px-4 py-3 text-sm">
          历史订单 {order}：支付结果以支付宝异步通知为准，到账后刷新本页即可看到专业版。
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            付费积分
            <Badge variant="secondary">AI 积分包</Badge>
          </CardTitle>
          <CardDescription>
            {quotaResult.ok
              ? `剩余 ${quotaResult.quota.remaining} 积分。余额计算时间：${quotaResult.quota.asOfTime || "—"}`
              : "暂时无法读取付费积分余额。"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {quotaResult.ok ? (
            <>
              <div className="flex justify-between border-b-[length:var(--border-width)] py-2">
                <span className="text-muted-foreground">可用余额</span>
                <span className="font-semibold">{quotaResult.quota.remaining} 积分</span>
              </div>
              <div className="flex justify-between border-b-[length:var(--border-width)] py-2">
                <span className="text-muted-foreground">已发放总额</span>
                <span>{quotaResult.quota.total} 积分</span>
              </div>
              <div className="flex justify-between border-b-[length:var(--border-width)] py-2">
                <span className="text-muted-foreground">已使用</span>
                <span>{quotaResult.quota.used} 积分</span>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">
              {quotaResult.error}。这不代表余额为零，请稍后刷新重试。
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button asChild size="sm">
              <Link href="/pricing">购买积分包</Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/ai">去用 AI 生成</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            免费额度
            {legacyPro ? <Badge variant="default">历史专业版</Badge> : null}
          </CardTitle>
          <CardDescription>
            {legacyPro && snapshot.currentPeriodEnd
              ? `历史专业版权益生效中，至 ${formatDate(snapshot.currentPeriodEnd)} 到期；期间 AI 不扣免费额度与积分。`
              : "按功能分别计算，先扣免费额度，用完后才按积分计费。"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {FEATURE_ORDER.map((feature) => {
            const quota = snapshot.freeAiByFeature[feature];
            const limit = quota?.limit ?? AI_FEATURE_QUOTA[feature];
            return (
              <div
                key={feature}
                className="flex justify-between gap-3 border-b-[length:var(--border-width)] py-2 text-sm last:border-b-0"
              >
                <span>
                  {AI_FEATURE_LABELS[feature]}
                  <span className="text-muted-foreground ml-1 text-xs">
                    用完后 {AI_FEATURE_POINT_COST[feature]} 积分/次
                  </span>
                </span>
                <span className="shrink-0">
                  {quota?.used ?? 0} / {limit}
                </span>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>最近积分核销</CardTitle>
          <CardDescription>
            最近 8 条记录。核销失败的调用不扣分；已扣分但服务失败的调用会按同一功能一次免费额度补偿。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentConsumptions.length === 0 ? (
            <p className="text-muted-foreground text-sm">还没有付费积分核销记录。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b-[length:var(--border-width)] text-left">
                    <th className="py-2 pr-4 font-medium">时间</th>
                    <th className="px-4 py-2 font-medium">功能</th>
                    <th className="px-4 py-2 font-medium">状态</th>
                    <th className="py-2 pl-4 text-right font-medium">关联请求号</th>
                  </tr>
                </thead>
                <tbody>
                  {recentConsumptions.map((row) => (
                    <tr key={row.id} className="border-b-[length:var(--border-width)] last:border-0">
                      <td className="py-2 pr-4 whitespace-nowrap">
                        {formatDate(row.createdAt)}
                      </td>
                      <td className="px-4 py-2">
                        {AI_FEATURE_LABELS[row.feature as AiFeature] ?? row.feature}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap">{describeConsumption(row)}</td>
                      <td className="text-muted-foreground py-2 pl-4 text-right font-mono text-xs">
                        {row.id}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>近 30 天 AI 用量</CardTitle>
          <CardDescription>
            累计 AI 请求 {formatNumber(requestCount)} 次（不含已补偿或退还的失败调用）。按模型汇总请求与词元；主动中断时词元可能尚未回填。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {modelUsage.length === 0 ? (
            <p className="text-muted-foreground text-sm">近 30 天还没有 AI 请求。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b-[length:var(--border-width)] text-left">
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
                      <tr key={row.modelId} className="border-b-[length:var(--border-width)] last:border-0">
                        <td className="py-2 pr-4">
                          <code className="break-all text-xs">{row.modelId}</code>
                        </td>
                        <td className="px-4 py-2 text-right">{formatNumber(Number(row.requests))}</td>
                        <td className="px-4 py-2 text-right">{formatNumber(promptTokens)}</td>
                        <td className="px-4 py-2 text-right">{formatNumber(completionTokens)}</td>
                        <td className="py-2 pl-4 text-right">
                          {formatNumber(promptTokens + completionTokens)}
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
