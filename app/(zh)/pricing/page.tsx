import { NoiseEffect } from "@/components/effects/noise-effect";
import { CreditPlans } from "@/components/nowpay/credit-plans";
import { NowpayReturnSync } from "@/components/nowpay/nowpay-return-sync";
import { PageViewBeacon } from "@/components/page-view-beacon";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getEntitlementSnapshot } from "@/lib/entitlements";
import {
  AI_FEATURE_LABELS,
  AI_FEATURE_POINT_COST,
  AI_FEATURE_QUOTA,
  type AiFeature,
} from "@/lib/ai/features";
import { AI_GENERATE_FREE_LIMIT, AI_HELPER_FREE_LIMIT } from "@/lib/constants";
import { getNowpayProductState, getNowpayQuota } from "@/lib/nowpay/service";
import { describeProductUnavailable } from "@/lib/nowpay/types";
import { SITE_CONTACT_EMAIL } from "@/lib/site";
import { getCurrentSession } from "@/lib/shared";
import { formatDate } from "@/utils/format-date";
import { FREE_SUB_FEATURES } from "@/utils/subscription";
import { faqJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";
import { Check, Mail, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = pageMetadata({
  title: "定价",
  description:
    "Ztheme 的主题编辑、保存、导出、对比度与规则校验、CLI 与公开 HTTP 入口免费。AI 功能先用免费额度，用完后可用支付宝购买积分包继续：生成主题 10 积分/次、网页提取主题 5 积分/次、其余辅助 AI 各 1 积分/次。",
  path: "/pricing",
  locale: "zh-CN",
});

// 档位、价格与余额都取决于运行时接口，不能在构建期固化
export const dynamic = "force-dynamic";

// 表格展示顺序：核心生成 → 网页提取 → 4 个辅助功能
const FEATURE_ORDER: AiFeature[] = [
  "generate-theme",
  "theme-extract",
  "enhance-prompt",
  "audit-explain",
  "suggest-tags",
  "derive-brand",
];

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ nowpay?: string }>;
}) {
  const { nowpay } = await searchParams;
  const [product, session] = await Promise.all([getNowpayProductState(), getCurrentSession()]);
  const userId = session?.user.id ?? null;

  const [quota, snapshot] = userId
    ? await Promise.all([getNowpayQuota(userId), getEntitlementSnapshot(userId)])
    : [null, null];

  const purchasable = product.enabled;
  const unavailableMessage = purchasable ? null : describeProductUnavailable(product);
  const returnFromPurchase = nowpay === "return";
  const faqs = pricingFaqs(purchasable);
  const lowestOption = product.chargingOptions[0];
  const legacyProUntil = snapshot?.tier === "pro" ? snapshot.currentPeriodEnd : null;

  return (
    <div className="from-background via-background to-muted/20 relative isolate min-h-screen bg-gradient-to-br">
      <PageViewBeacon event="PRICING_VIEWED" />
      {/* Background decoration */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="bg-primary/10 absolute top-0 right-0 size-80 translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" />
        <div className="bg-secondary/10 absolute bottom-0 left-0 size-80 -translate-x-1/2 translate-y-1/2 rounded-full blur-3xl" />
      </div>

      <div className="relative container mx-auto space-y-24 px-4 py-20 md:px-6">
        {/* Header Section */}
        <section className="space-y-3 text-center">
          <h1 className="from-foreground to-foreground/50 bg-gradient-to-r bg-clip-text text-5xl font-bold tracking-tight text-pretty text-transparent md:text-6xl">
            选择适合你的 AI 积分包
          </h1>
          <p className="text-muted-foreground mx-auto max-w-3xl text-base text-balance md:text-lg">
            主题编辑、保存、分享、导出与校验始终免费；AI 功能先用免费体验额度，用完后用支付宝购买积分包继续。
          </p>
        </section>

        {returnFromPurchase ? <NowpayReturnSync /> : null}

        {/* Pricing Cards */}
        <section className="mx-auto grid max-w-5xl gap-8 md:grid-cols-2 lg:gap-12">
          {/* Free Plan */}
          <Card className="group relative flex flex-col overflow-hidden border-[length:var(--border-width-strong)] transition-all duration-300">
            <CardHeader className="space-y-2 border-b-[length:var(--border-width)] pb-6">
              <div className="flex items-center gap-3">
                <CardTitle className="text-4xl font-medium">免费版</CardTitle>
              </div>
              <div className="flex items-baseline">
                <span className="text-4xl font-bold tracking-tight lg:text-5xl">¥0</span>
                <span className="text-muted-foreground text-lg">/永久</span>
              </div>
              <p className="text-muted-foreground text-sm">
                无需订阅，免费额度按功能分别计算
              </p>
            </CardHeader>
            <CardContent className="flex-1 pt-6">
              <ul className="space-y-3">
                {FREE_SUB_FEATURES.map((feature, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <div className="bg-primary/15 flex items-center justify-center rounded-md p-1">
                      <Check className="text-primary size-3 stroke-2" />
                    </div>
                    <span className="text-sm">{feature.description}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardContent className="pt-0">
              <Button
                asChild
                variant="outline"
                className="hover:bg-muted/50 h-12 w-full text-base font-medium transition-all duration-200"
                size="lg"
              >
                <Link href="/editor/theme">免费开始使用</Link>
              </Button>
            </CardContent>
          </Card>

          {/* Credits Plan */}
          <Card className="group ring-primary/50 from-card to-primary/5 relative border-[length:var(--border-width-strong)] bg-gradient-to-b ring-2 transition-all duration-300">
            <div className="relative flex h-full flex-col">
              <CardHeader className="relative space-y-2 border-b-[length:var(--border-width)] pb-6">
                <NoiseEffect />
                <div className="flex items-center gap-3">
                  <CardTitle className="text-4xl font-medium">AI 积分包</CardTitle>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-4xl font-bold tracking-tight lg:text-5xl">
                    {purchasable && lowestOption ? `¥${lowestOption.price}` : "即将开放"}
                  </span>
                  {purchasable && lowestOption ? (
                    <span className="text-muted-foreground text-lg">
                      起 · {lowestOption.quotaAmount} 积分起
                    </span>
                  ) : null}
                </div>
                <p className="text-muted-foreground text-sm">
                  {purchasable
                    ? "支付宝支付 · 一次购买，不自动续费 · 积分可加购累加"
                    : (unavailableMessage ?? "积分包正在准备中")}
                </p>
              </CardHeader>
              <CardContent className="flex-1 space-y-5 pt-6">
                {userId && quota && snapshot ? (
                  <div className="bg-muted/30 space-y-1 rounded-lg border-[length:var(--border-width)] p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">我的付费积分</span>
                      <span className="font-semibold">
                        {quota.ok ? `${quota.quota.remaining} 积分` : "暂时无法读取"}
                      </span>
                    </div>
                    {!quota.ok ? (
                      <p className="text-muted-foreground text-xs">{quota.error}</p>
                    ) : null}
                    <p className="text-muted-foreground text-xs">
                      {legacyProUntil
                        ? `历史专业版权益生效中（${formatDate(legacyProUntil)} 到期），期间 AI 不扣积分。`
                        : `生成主题免费还剩 ${snapshot.freeAiRequestsRemaining} 次。`}
                      {" · "}
                      <Link href="/settings/portal" className="underline underline-offset-4">
                        查看积分与用量
                      </Link>
                    </p>
                  </div>
                ) : null}

                <CreditPlans
                  enabled={purchasable}
                  options={product.chargingOptions}
                  loggedIn={Boolean(userId)}
                  unavailableMessage={unavailableMessage}
                />
              </CardContent>
            </div>
          </Card>
        </section>

        {/* Consumption table */}
        <section className="mx-auto max-w-4xl space-y-4">
          <div className="space-y-2 text-center">
            <h2 className="text-3xl font-bold tracking-tight">积分怎么用</h2>
            <p className="text-muted-foreground mx-auto max-w-2xl text-sm text-balance md:text-base">
              每个 AI 功能先扣各自的免费额度（生成主题 {AI_GENERATE_FREE_LIMIT} 次，其余辅助 AI 各{" "}
              {AI_HELPER_FREE_LIMIT} 次）；免费额度用完后，再按下面的价格扣付费积分。
            </p>
          </div>
          <div className="bg-card/60 overflow-x-auto rounded-2xl border-[length:var(--border-width)]">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-muted-foreground border-b-[length:var(--border-width)] text-left">
                  <th className="px-4 py-3 font-medium">AI 功能</th>
                  <th className="px-4 py-3 text-right font-medium">免费体验</th>
                  <th className="px-4 py-3 text-right font-medium">用完后</th>
                </tr>
              </thead>
              <tbody>
                {FEATURE_ORDER.map((feature) => (
                  <tr key={feature} className="border-b-[length:var(--border-width)] last:border-0">
                    <td className="px-4 py-3">{AI_FEATURE_LABELS[feature]}</td>
                    <td className="text-muted-foreground px-4 py-3 text-right">
                      {AI_FEATURE_QUOTA[feature]} 次
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {AI_FEATURE_POINT_COST[feature]} 积分/次
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-center text-xs">
            图片生成主题按“生成主题”计费；历史专业版权益生效期间不扣免费额度与积分。
          </p>
        </section>

        <section className="mx-auto max-w-4xl">
          <div className="bg-card/50 flex flex-col gap-6 rounded-2xl border-[length:var(--border-width)] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="space-y-2">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <Sparkles className="text-primary size-5" />
                免费版也带完整校验
              </h2>
              <p className="text-muted-foreground text-sm">
                对比度、规则与 CJK 三项判定随主题一起生成；公开主题可以打开审计报告、嵌入徽章，命令行与 CI 同样可用。
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href="/themes/modern-minimal/audit">看示例报告</Link>
              </Button>
              <Button asChild>
                <Link href="/cli">了解 CLI</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* FAQs Section */}
        <section className="mx-auto max-w-3xl space-y-8">
          <div className="space-y-2 text-center">
            <h2 className="from-foreground to-foreground/80 bg-gradient-to-r bg-clip-text text-3xl font-bold tracking-tight text-transparent md:text-4xl">
              常见问题
            </h2>
            <p className="text-muted-foreground mx-auto max-w-2xl text-base text-balance md:text-lg">
              这里汇总了你可能关心的问题；如需更多帮助，请{" "}
              <Link href={`mailto:${SITE_CONTACT_EMAIL}`} className="text-primary hover:underline">
                联系我们
              </Link>
              .
            </p>
          </div>

          <Accordion type="single" collapsible className="w-full">
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd(faqs)) }}
            />
            {faqs.map((faq, i) => (
              <AccordionItem
                key={i}
                value={`item-${i}`}
                className="border-border/40 group border-b-[length:var(--border-width)] py-2"
              >
                <AccordionTrigger className="group-hover:text-primary text-left font-medium transition-colors hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{faq.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>

        {/* Bottom Section */}
        <div className="text-center">
          <div className="mx-auto max-w-2xl space-y-2">
            <p className="text-muted-foreground text-pretty">需要定制或有疑问？</p>
            <Link href={`mailto:${SITE_CONTACT_EMAIL}`}>
              <Button variant="link">
                <Mail className="size-4" />
                与我们联系
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function pricingFaqs(purchasable: boolean) {
  return [
    {
      question: "现在可以买积分包吗？",
      answer: purchasable
        ? "可以。点击上方档位后用支付宝付款；档位与价格以支付宝“即刻收”页面展示为准，支付完成后回到本站刷新余额即可。"
        : "积分包正在准备中，暂时不能购买；支付宝支付开放后本页会展示可购档位，免费额度仍可正常使用。",
    },
    {
      question: "哪些功能收费？",
      answer:
        "主题编辑、保存、分享、导出、对比度与规则校验、CLI 与公开 HTTP 入口都免费。只有 AI 功能会消耗额度：生成主题免费 3 次，其余辅助 AI 各 1 次；用完后按积分计费。",
    },
    {
      question: "积分怎么扣？",
      answer:
        "生成主题 10 积分/次，从网页提取主题 5 积分/次，润色提示词、解释审计结果、建议主题标签、推导品牌配色各 1 积分/次。服务端先扣免费额度，用完后才核销积分；积分不足时不会放行 AI 调用。",
    },
    {
      question: "积分可以加购吗？会过期吗？",
      answer:
        "积分包为一次购买、不自动续费，可多次购买，新增积分自动累加。有效期与退款规则以支付宝购买页及本页说明为准；虚拟积分核销后不支持退回。",
    },
    {
      question: "AI 调用失败会扣积分吗？",
      answer:
        "服务端在调用模型前完成核销。若已扣积分但 AI 服务失败，本站会按同一功能的一次免费额度自动补偿，可在“积分与用量”页查看记录。客户端主动中断不予补偿。",
    },
    {
      question: "支付安全吗？",
      answer:
        "支付由支付宝处理，我们不接触银行卡号、支付密码或验证码，只保存购买入口请求号、核销请求号、功能与积分数量用于对账。",
    },
  ];
}
