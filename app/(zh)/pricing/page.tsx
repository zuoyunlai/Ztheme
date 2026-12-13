import { NoiseEffect } from "@/components/effects/noise-effect";
import { BuyProButton } from "@/components/buy-pro-button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { isAlipayConfigured } from "@/lib/alipay";
import {
  AI_GENERATE_FREE_LIMIT,
  MAX_FREE_THEMES,
  PRO_PACK_DAYS,
  PRO_PACK_PRICE_CENTS,
} from "@/lib/constants";
import { FULL_REFUND_GRACE_DAYS, REFUND_WINDOW_DAYS } from "@/lib/refund-policy";
import { SITE_CONTACT_EMAIL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { FREE_SUB_FEATURES, PRO_SUB_FEATURES } from "@/utils/subscription";
import { Calendar, Check, Circle, Mail } from "lucide-react";
import Link from "next/link";
import { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { faqJsonLd, serializeJsonLd } from "@/lib/json-ld";

export const metadata: Metadata = pageMetadata({
  title: "定价",
  description: `Ztheme 定价：核心编辑、全部内置预设、对比度与 CJK 校验、CSS 与 registry 导出免费；专业版为 ${PRO_PACK_DAYS} 天时长包，一次购买不自动续费。`,
  path: "/pricing",
  locale: "zh-CN",
});

// 购买入口是否开放取决于运行时是否配置好支付宝密钥；不能在构建期固化
export const dynamic = "force-dynamic";

export default function PricingPage() {
  const paymentConfigured = isAlipayConfigured();
  const faqs = pricingFaqs(paymentConfigured);
  const price = PRO_PACK_PRICE_CENTS / 100;

  return (
    <div className="from-background via-background to-muted/20 relative isolate min-h-screen bg-gradient-to-br">
      <PageViewBeacon event="PRICING_VIEWED" />
      {/* Background decoration */}
      <div className="absolute inset-0 overflow-hidden">
        <div className="bg-primary/10 absolute top-0 right-0 size-80 translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" />
        <div className="bg-secondary/10 absolute bottom-0 left-0 size-80 -translate-x-1/2 translate-y-1/2 rounded-full blur-3xl" />
      </div>

      <div className="relative container mx-auto space-y-28 px-4 py-20 md:px-6">
        {/* Header Section */}
        <section className="space-y-2 text-center">
          <h1 className="from-foreground to-foreground/50 bg-gradient-to-r bg-clip-text text-5xl font-bold tracking-tight text-pretty text-transparent md:text-6xl">
            选择适合你的套餐
          </h1>
          <p className="text-muted-foreground mx-auto max-w-3xl text-base text-balance md:text-lg">
            免费版覆盖全部核心能力；专业版为 {PRO_PACK_DAYS} 天时长包，一次购买，不自动续费。
          </p>
        </section>

        {/* Pricing Cards */}
        <section className="mx-auto grid max-w-5xl gap-8 md:grid-cols-2 lg:gap-12">
          {/* Free Plan */}
          <Card className="group relative flex flex-col overflow-hidden border-2 transition-all duration-300">
            <CardHeader className="space-y-2 border-b">
              <div className="flex items-center gap-3">
                <CardTitle className="text-4xl font-medium">免费版</CardTitle>
              </div>
              <div className="flex items-baseline">
                <span className="text-4xl font-bold tracking-tight lg:text-5xl">¥0</span>
                <span className="text-muted-foreground text-lg">/月</span>
              </div>
              <p className="text-muted-foreground text-sm">无需信用卡</p>
            </CardHeader>
            <CardContent className="flex-1 pt-6">
              <ul className="space-y-3">
                {FREE_SUB_FEATURES.map((feature, index) => (
                  <li key={index} className="flex items-start gap-3">
                    <div className="bg-primary/15 flex items-center justify-center rounded-full p-1">
                      {feature.status === "done" ? (
                        <Check className="text-primary size-3 stroke-2" />
                      ) : (
                        <Circle className="text-muted-foreground size-3 stroke-2" />
                      )}
                    </div>
                    <span className="text-sm">{feature.description}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter>
              <Button
                asChild
                variant="outline"
                className="hover:bg-muted/50 h-12 w-full text-base font-medium transition-all duration-200"
                size="lg"
              >
                <Link href="/editor/theme">免费开始使用</Link>
              </Button>
            </CardFooter>
          </Card>

          {/* Pro Plan */}
          <Card className="group ring-primary/50 from-card to-primary/5 relative border-2 bg-gradient-to-b ring-2 transition-all duration-300">
            <div className="relative flex h-full flex-col">
              <CardHeader className="relative space-y-2 border-b">
                <NoiseEffect />

                <div className="flex items-center gap-3">
                  <CardTitle className="text-4xl font-medium">专业版</CardTitle>
                </div>
                <div className="flex items-baseline">
                  <span className="text-4xl font-bold tracking-tight lg:text-5xl">¥{price}</span>
                  <span className="text-muted-foreground text-lg">/{PRO_PACK_DAYS} 天</span>
                </div>
                <p className="text-muted-foreground text-sm">
                  {paymentConfigured
                    ? `支付宝支付 · 一次购买，${PRO_PACK_DAYS} 天有效，不自动续费`
                    : "支付宝独立开发者接入审核中，暂不可购买"}
                </p>
              </CardHeader>
              <CardContent className="flex-1 pt-6">
                <p className="text-muted-foreground mb-4 text-sm font-medium">
                  包含免费版全部功能，另加：
                </p>
                <ul className="space-y-3">
                  {PRO_SUB_FEATURES.map((feature, index) => (
                    <li key={index} className="flex items-start gap-3">
                      <div
                        className={cn(
                          "flex items-center justify-center rounded-full p-1",
                          feature.status === "done" ? "bg-primary/15" : "bg-muted-foreground/25"
                        )}
                      >
                        {feature.status === "done" ? (
                          <Check className="text-primary size-3 stroke-2" />
                        ) : (
                          <Calendar className="text-muted-foreground size-3 stroke-2" />
                        )}
                      </div>
                      <span
                        className={cn(
                          "text-sm font-medium",
                          feature.status === "done" ? "text-foreground" : "text-muted-foreground"
                        )}
                      >
                        {feature.description}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
              <CardFooter className="flex-col gap-2">
                {paymentConfigured ? (
                  <BuyProButton className="h-12 w-full text-base font-medium" />
                ) : (
                  <Button size="lg" className="h-12 w-full text-base font-medium" disabled>
                    支付接入中
                  </Button>
                )}
                <p className="text-muted-foreground text-xs">
                  {paymentConfigured
                    ? "购买后立即生效；可在账号设置里查看到期时间"
                    : "当前免费额度用完后无法继续 AI 生成，已保存的主题不受影响"}
                </p>
              </CardFooter>
            </div>
          </Card>
        </section>

        <section className="mx-auto max-w-4xl">
          <div className="bg-card/50 flex flex-col gap-6 rounded-2xl border p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="space-y-2">
              <h2 className="text-xl font-semibold">免费版也带完整校验</h2>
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
                className="border-border/40 group border-b py-2"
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
            <p className="text-muted-foreground text-pretty">
              需要定制或有疑问？
            </p>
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

function pricingFaqs(paymentConfigured: boolean) {
  return [
    {
      question: "现在可以购买专业版吗？",
      answer: paymentConfigured
        ? `可以。支付宝支付，一次购买 ${PRO_PACK_DAYS} 天专业版（¥${PRO_PACK_PRICE_CENTS / 100}），不自动续费。`
        : "暂时不能。支付宝独立开发者接入还在审核，开放后会在本页说明。当前可以直接使用免费版：主题定制、保存与导出不限次数，AI 生成有免费额度上限。",
    },
    {
      question: "我还能免费使用 Ztheme 吗？",
      answer: `可以。免费版覆盖全部核心能力：主题定制与导出不限次数，最多保存 ${MAX_FREE_THEMES} 套主题，AI 生成最多 ${AI_GENERATE_FREE_LIMIT} 次。不付费也能做出主题并导出。`,
    },
    {
      question: "专业版提供免费试用吗？",
      answer: `没有单独的专业版试用。但免费版本身就能用 AI 生成最多 ${AI_GENERATE_FREE_LIMIT} 次，手动调主题则不限次数。`,
    },
    {
      question: "买了之后能退吗？",
      answer: `可以。付款后 ${REFUND_WINDOW_DAYS} 天内可申请退款：前 ${FULL_REFUND_GRACE_DAYS} 天全额退款，之后按未使用的天数比例退还。`,
    },
    {
      question: "专业版到期后，已保存的主题会怎样？",
      answer:
        "你创建的所有主题永远归你所有。到期后只是回到免费版额度，已保存的主题仍然可以完整访问。",
    },
    {
      question: "支付安全吗？",
      answer: paymentConfigured
        ? "支付由支付宝处理，我们不接触银行卡号、支付密码或验证码，只保存订单号、金额与支付结果。"
        : "目前暂不收取任何费用，也没有接入在线支付。开放时会通过支付宝处理，并在隐私政策里说明数据处理方式。",
    },
  ];
}
