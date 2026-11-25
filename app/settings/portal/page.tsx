import { db } from "@/db";
import { aiUsage, subscription } from "@/db/schema";
import { auth } from "@/lib/auth";
import { AI_REQUEST_FREE_TIER_LIMIT } from "@/lib/constants";
import { formatDate } from "@/utils/format-date";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { and, count, eq } from "drizzle-orm";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "管理订阅",
};

export default async function SubscriptionPage() {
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

  const [active] = await db
    .select()
    .from(subscription)
    .where(and(eq(subscription.userId, userId), eq(subscription.status, "active")));

  const [{ requests = 0 } = { requests: 0 }] = await db
    .select({ requests: count() })
    .from(aiUsage)
    .where(eq(aiUsage.userId, userId));

  const requestCount = Number(requests);
  const isPro =
    !!active && active.productId === process.env.NEXT_PUBLIC_TWEAKCN_PRO_PRODUCT_ID;
  const remaining = isPro ? null : Math.max(0, AI_REQUEST_FREE_TIER_LIMIT - requestCount);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">管理订阅</h1>
        <p className="text-muted-foreground text-sm">
          这里显示你当前的套餐状态与使用量。支付与发票由结算服务商托管，境内版本接入人民币支付后会在此处补齐。
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            当前套餐
            <Badge variant={isPro ? "default" : "secondary"}>{isPro ? "专业版" : "免费版"}</Badge>
          </CardTitle>
          <CardDescription>
            {isPro
              ? "AI 生成主题不限次数。"
              : `AI 生成主题共 ${AI_REQUEST_FREE_TIER_LIMIT} 次免费额度，已用 ${requestCount} 次。`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">状态</span>
            <span>{isPro ? "生效中" : "未订阅"}</span>
          </div>
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">当前周期结束</span>
            <span>{active ? formatDate(active.currentPeriodEnd) : "—"}</span>
          </div>
          <div className="flex justify-between border-b py-2">
            <span className="text-muted-foreground">到期后</span>
            <span>{isPro ? "自动续期" : "保持免费版"}</span>
          </div>
          <div className="flex justify-between py-2">
            <span className="text-muted-foreground">剩余 AI 次数</span>
            <span>{remaining === null ? "不限" : remaining}</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>账单与发票</CardTitle>
          <CardDescription>
            线上订阅由 Polar 托管，其顾客门户在境内无法访问。接入人民币支付后，账单与发票会改为站内查看。
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
