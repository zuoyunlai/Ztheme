"use client";

import { SectionHeading } from "@/components/examples/marketing/section-heading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { BuildingIcon, CircleCheckIcon, StarIcon, ZapIcon, type LucideIcon } from "lucide-react";
import { useState } from "react";

type BillingPeriod = "yearly" | "monthly";

type Plan = {
  icon: LucideIcon;
  title: string;
  description: string;
  amounts: Record<BillingPeriod, number>;
  features: string[];
  mostPopular?: boolean;
  buttonVariant?: "default" | "outline";
};

const plans: Plan[] = [
  {
    icon: StarIcon,
    title: "入门版",
    description: "适合希望在日常工作中获得 AI 助力的个人。",
    amounts: { yearly: 10, monthly: 15 },
    features: [
      "无限项目",
      "AI 驱动的洞察",
      "无缝集成",
      "社区支持",
    ],
    buttonVariant: "outline",
  },
  {
    icon: ZapIcon,
    title: "Pro",
    description: "适合希望实时协作的快节奏团队。",
    amounts: { yearly: 24, monthly: 32 },
    features: [
      "包含入门版全部功能",
      "实时协作",
      "高级报表",
      "优先支持",
    ],
    mostPopular: true,
  },
  {
    icon: BuildingIcon,
    title: "企业版",
    description: "适合需要规模化安全、管控与支持的组织。",
    amounts: { yearly: 48, monthly: 60 },
    features: [
      "包含专业版全部功能",
      "单点登录与审计日志",
      "专属客户成功经理",
      "自定义集成",
    ],
    buttonVariant: "outline",
  },
];

export function Pricing() {
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>("yearly");

  return (
    <section className="py-12 lg:py-20">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-5 lg:gap-16 lg:px-8">
        <div className="flex flex-col gap-5">
          <SectionHeading
            tagline="Pricing"
            title="简单定价，更聪明地工作"
            body="星海集团为你准备了合适的方案，帮你加速前进。"
          />

          <Tabs
            className="w-full"
            value={billingPeriod}
            onValueChange={(value) => setBillingPeriod(value as BillingPeriod)}
          >
            <TabsList className="mx-auto w-full sm:w-fit">
              <TabsTrigger value="yearly">按年计费</TabsTrigger>
              <TabsTrigger value="monthly">按月计费</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="grid items-stretch gap-5 lg:grid-cols-3">
          {plans.map((plan) => (
            <PricingCard key={plan.title} plan={plan} billingPeriod={billingPeriod} />
          ))}
        </div>
      </div>
    </section>
  );
}

function PricingCard({ plan, billingPeriod }: { plan: Plan; billingPeriod: BillingPeriod }) {
  return (
    <Card className={cn("w-full", plan.mostPopular && "border-primary border-[length:var(--border-width-strong)]")}>
      <CardHeader>
        <div className="bg-muted flex size-12 shrink-0 items-center justify-center rounded-md border-[length:var(--border-width)]">
          <plan.icon className="text-primary size-4" />
        </div>
        {plan.mostPopular && (
          <CardAction>
            <Badge>最受欢迎</Badge>
          </CardAction>
        )}
      </CardHeader>

      <CardContent>
        <CardTitle className="text-lg">{plan.title}</CardTitle>
        <CardDescription>{plan.description}</CardDescription>
      </CardContent>

      <CardContent className="mt-auto flex gap-2">
        <span className="self-end text-5xl font-medium tracking-tight tabular-nums">
          ${plan.amounts[billingPeriod]}
        </span>
        <div className="flex flex-col self-end">
          <span className="text-sm font-medium">每月</span>
          <span className="text-muted-foreground text-sm">另加当地税费</span>
        </div>
      </CardContent>

      <CardContent>
        <Button variant={plan.buttonVariant ?? "default"} size="lg" className="w-full">
          开始使用
        </Button>
      </CardContent>

      <CardContent className="flex flex-col items-stretch gap-3">
        {plan.features.map((feature) => (
          <div key={feature} className="flex gap-1.5">
            <CircleCheckIcon className="text-muted-foreground mt-1 size-4 shrink-0" />
            <span className="flex-1 text-base">{feature}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
