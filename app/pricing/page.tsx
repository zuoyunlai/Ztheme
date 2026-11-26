import { NoiseEffect } from "@/components/effects/noise-effect";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { AI_REQUEST_FREE_TIER_LIMIT } from "@/lib/constants";
import { SITE_CONTACT_EMAIL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { FREE_SUB_FEATURES, PRO_SUB_FEATURES } from "@/utils/subscription";
import { Calendar, Check, Circle, Mail } from "lucide-react";
import Link from "next/link";
import { CheckoutButton } from "./components/checkout-button";
import { Metadata } from "next";
import { Testimonials } from "@/components/home/testimonials";

export const metadata: Metadata = {
  title: "定价 — Ztheme",
  robots: "index, follow",
};

export default function PricingPage() {
  return (
    <div className="from-background via-background to-muted/20 relative isolate min-h-screen bg-gradient-to-br">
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
            免费开始打造精美的主题，准备好后再升级到专业版。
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
                <p className="text-muted-foreground text-sm">按月计费 • 随时可取消</p>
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
              <CardFooter>
                <CheckoutButton size="lg" className="h-12 w-full text-base font-medium" />
              </CardFooter>
            </div>
          </Card>
        </section>

        <div className="-mt-8">
          <Testimonials />
        </div>

        {/* FAQs Section */}
        <section className="mx-auto max-w-3xl space-y-8">
          <div className="space-y-2 text-center">
            <h2 className="from-foreground to-foreground/80 bg-gradient-to-r bg-clip-text text-3xl font-bold tracking-tight text-transparent md:text-4xl">
              常见问题
            </h2>
            <p className="text-muted-foreground mx-auto max-w-2xl text-base text-balance md:text-lg">
              Here&apos;s everything you may want to know. For any other info, just{" "}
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
    question: "升级到专业版能得到什么？",
    answer: `无限次 AI 生成主题、用图片生成主题、无限量保存主题、优先支持，以及后续持续上线的新功能。`,
  },
  {
    question: "我还能免费使用 Ztheme 吗？",
    answer: `可以。Ztheme 的免费版已经覆盖完整：主题定制、全部预设主题，以及最多 ${AI_REQUEST_FREE_TIER_LIMIT} 次免费 AI 生成。不付费也能做出主题并导出。`,
  },
  {
    question: "专业版提供免费试用吗？",
    answer: `没有单独的专业版试用。但免费版本身就能用 AI 生成最多 ${AI_REQUEST_FREE_TIER_LIMIT} 套主题，手动调主题则不限次数。`,
  },
  {
    question: "降级到免费版后，已保存的主题会怎样？",
    answer:
      "你创建的所有主题永远归你所有。从专业版降级后，你仍可完整访问自己创建的主题，只是 AI 生成额度和功能会回到免费版的限制。",
  },
  {
    question: "可以随时取消或切换套餐吗？",
    answer:
      "可以。订阅完全由你自己控制：在账号设置里随时取消，取消后当前计费周期结束前仍保留专业版权限，到期自动回到免费版。",
  },
  {
    question: "支付安全吗？",
    answer:
      "支付经由 Polar 处理，采用行业标准的加密方式；你的支付信息不会存在我们的服务器上。",
  },
];
