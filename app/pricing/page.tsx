import { NoiseEffect } from "@/components/effects/noise-effect";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { PageViewBeacon } from "@/components/page-view-beacon";
import { AI_REQUEST_FREE_TIER_LIMIT, MAX_FREE_THEMES } from "@/lib/constants";
import { SITE_CONTACT_EMAIL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { FREE_SUB_FEATURES, PRO_SUB_FEATURES } from "@/utils/subscription";
import { Calendar, Check, Circle, Mail } from "lucide-react";
import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "定价 — Ztheme",
  robots: "index, follow",
};

export default function PricingPage() {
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
            免费版覆盖全部核心能力；专业版正在接入境内支付，开放后会在这里说明。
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
                  <span className="text-4xl font-bold tracking-tight lg:text-5xl">¥8</span>
                  <span className="text-muted-foreground text-lg">/月</span>
                </div>
                <p className="text-muted-foreground text-sm">正在接入境内支付（微信 / 支付宝），暂不可购买</p>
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
                <Button size="lg" className="h-12 w-full text-base font-medium" disabled>
                  专业版即将开放
                </Button>
                <p className="text-muted-foreground text-xs">
                  当前免费额度用完后无法继续 AI 生成，已保存的主题不受影响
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
            {PRICING_FAQS.map((faq, i) => (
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

const PRICING_FAQS = [
  {
    question: "现在可以购买专业版吗？",
    answer: `暂时不能。支付通道正在接入（国内可用的微信 / 支付宝）。当前直接使用免费版：主题定制、保存与导出不限次数，AI 生成有免费额度上限。专业版开放后会在本页说明。`,
  },
  {
    question: "我还能免费使用 Ztheme 吗？",
    answer: `可以。免费版覆盖全部核心能力：主题定制与导出不限次数，最多保存 ${MAX_FREE_THEMES} 套主题，AI 生成最多 ${AI_REQUEST_FREE_TIER_LIMIT} 次。不付费也能做出主题并导出。`,
  },
  {
    question: "专业版提供免费试用吗？",
    answer: `没有单独的专业版试用。但免费版本身就能用 AI 生成最多 ${AI_REQUEST_FREE_TIER_LIMIT} 次，手动调主题则不限次数。`,
  },
  {
    question: "专业版开放后，已保存的主题会怎样？",
    answer:
      "你创建的所有主题永远归你所有。无论是否订阅，都可以完整访问自己创建的主题。",
  },
  {
    question: "支付安全吗？",
    answer:
      "目前暂不收取任何费用，也没有接入支付。开放支付时会使用境内可用的微信 / 支付宝，并在隐私政策里说明数据处理方式。",
  },
];
