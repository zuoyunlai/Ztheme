"use client";

import { useState, useEffect } from "react";
import { FigmaHeader } from "@/components/figma-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Logo from "@/assets/logo.svg";
import Shadcncraft from "@/assets/shadcraft.svg";
import FigmaIcon from "@/assets/figma.svg";
import { Check, X, ArrowUpRight, Plug, Paintbrush } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { SITE_URL } from "@/lib/site";
import { FIGMA_CONSTANTS, redirectToShadcncraft } from "@/lib/figma-constants";
import { FIGMA_PREVIEW } from "@/lib/figma-preview";

export default function FigmaPage() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const steps = FIGMA_CONSTANTS.steps.map((step, index) => ({
    ...step,
    icon:
      index === 0 ? (
        <FigmaIcon className="h-6 w-6" />
      ) : index === 1 ? (
        <Plug className="h-6 w-6" />
      ) : (
        <Paintbrush className="h-6 w-6" />
      ),
  }));

  const handleGetStarted = () => {
    redirectToShadcncraft();
  };

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 10) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Structured data for SEO
  //
  // 只声明页面上真能看到、且我们真能证实的东西。原先有三处「标记与页面不一致」：
  //   - aggregateRating 5 分 / 100+ 条：没有任何真实评价来源，且 Google 不允许自我评价；
  //   - offers.price 89 与可见价 ¥119 不符；
  //   - priceValidUntil 2025-12-31 早已过期。
  // additionalProperty 的「51 组件 / 44 区块」也与页面上「242 Pro Components /
  // 121 Pro Blocks」互相矛盾，且我们无法核实哪个对——所以整块删掉，不猜。
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Shadcncraft Figma UI Kit - Ztheme 集成",
    description: "专业 Figma UI 套件，支持深色模式，并与 Ztheme 主题无缝集成",
    image: `${SITE_URL}/figma-onboarding/shadcraft-preview.jpg`,
    brand: {
      "@type": "Brand",
      name: "Shadcncraft",
    },
    offers: {
      "@type": "Offer",
      price: String(FIGMA_CONSTANTS.priceCny),
      priceCurrency: "CNY",
      availability: "https://schema.org/InStock",
      url: FIGMA_CONSTANTS.shadcncraftUrl,
      seller: {
        "@type": "Organization",
        name: "Shadcncraft",
      },
    },
    category: "Design Software",
  };

  return (
    <>
      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      <div className="relative min-h-screen">
        {/* Gradient Background using CSS variables */}
        <div className="from-background via-muted/20 to-accent/10 fixed inset-0 -z-10 bg-gradient-to-br" />
        <div className="from-primary/5 to-secondary/10 fixed inset-0 -z-10 bg-gradient-to-tr via-transparent" />

        {/* Header */}
        <FigmaHeader
          isScrolled={isScrolled}
          mobileMenuOpen={mobileMenuOpen}
          setMobileMenuOpen={setMobileMenuOpen}
        />

        {/* Main Content */}
        <main className="container mx-auto max-w-[600px] p-4 pt-8">
          {/* Header Section */}
          <header className="p-8 pb-5">
            <div className="flex items-center justify-center gap-2">
              <div className="flex items-center gap-2">
                <Logo className="h-6 w-6" alt="Ztheme 标志" />
                <div className="text-lg font-bold">Ztheme</div>
              </div>
              <X className="h-4 w-4" aria-hidden="true" />
              <Link href={FIGMA_CONSTANTS.shadcncraftUrl} target="_blank" rel="noopener noreferrer">
                <div className="flex items-center gap-2">
                  <Shadcncraft className="h-6 w-6" alt="Shadcncraft 标志" />
                  <div className="text-lg font-bold">shadcncraft</div>
                </div>
              </Link>
            </div>
          </header>

          <div className="space-y-16 px-8 pb-32">
            {/* Hero Section */}
            <section className="space-y-6 text-center">
              <h1 className="text-5xl leading-12 font-semibold tracking-tight">
                把你的主题应用到终极 Figma UI 套件
              </h1>

              <div className="flex justify-center gap-3.5">
                <Button size="lg" className="h-10 px-8" onClick={handleGetStarted}>
                  开始使用
                </Button>
                <Link href={FIGMA_CONSTANTS.previewUrl} target="_blank" rel="noopener noreferrer">
                  <Button variant="outline" size="lg" className="h-10 gap-2 px-8">
                    <FigmaIcon className="h-4 w-4" />
                    预览
                  </Button>
                </Link>
              </div>

              <div className="space-y-1.5 pt-1">
                <p className="text-muted-foreground text-sm">深受顶尖设计师信赖</p>
                <div
                  className="flex justify-center -space-x-3"
                  role="group"
                  aria-label="设计师头像"
                >
                  {FIGMA_CONSTANTS.designers.map((designer, index) => (
                    <Avatar key={index} className="border-background h-8 w-8 border-2">
                      <AvatarImage src={designer.avatar} alt={`${designer.name} avatar`} />
                      <AvatarFallback className="text-xs">{designer.fallback}</AvatarFallback>
                    </Avatar>
                  ))}
                </div>
              </div>
            </section>

            {/* How it works */}
            <section className="space-y-4">
              <h2 className="text-center text-2xl font-semibold">工作原理</h2>
              <div className="border-border rounded-2xl border-[length:var(--border-width)] px-6">
                <div className="divide-border grid grid-cols-3 divide-x-[length:var(--border-width)]">
                  {steps.map((step, index) => (
                    <article
                      key={index}
                      className="space-y-2 px-6 py-6 text-center first:pl-0 last:pr-0"
                    >
                      <div className="text-foreground mb-2 flex justify-center" aria-hidden="true">
                        {step.icon}
                      </div>
                      <p className="text-muted-foreground text-sm">{step.step}</p>
                      <h3 className="font-semibold">{step.title}</h3>
                      <p className="text-muted-foreground sr-only text-sm">{step.description}</p>
                    </article>
                  ))}
                </div>
              </div>
            </section>

            {/* Feature Description */}
            <section className="space-y-6 text-center">
              <div className="mx-auto max-w-sm space-y-1.5">
                <h2 className="text-2xl font-semibold">
                  面向专业人士的高品质 Figma UI 套件
                </h2>
                <p className="text-muted-foreground">
                  Shadcncraft 内置大量高品质组件，忠于 shadcn/ui 的设计理念。
                </p>
              </div>

              {/* Demo UI Preview */}
              <figure className="border-border relative overflow-hidden rounded-2xl border-[length:var(--border-width)]">
                <Image
                  src={FIGMA_PREVIEW.src}
                  alt={FIGMA_PREVIEW.alt}
                  width={FIGMA_PREVIEW.width}
                  height={FIGMA_PREVIEW.height}
                  sizes="(min-width: 640px) 504px, calc(100vw - 96px)"
                  className="h-auto w-full"
                />
              </figure>

              <Link href={FIGMA_CONSTANTS.shadcncraftUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="link" className="gap-1 text-sm">
                  了解更多 Shadcncraft
                  <ArrowUpRight className="h-3 w-3" />
                </Button>
              </Link>
            </section>

            {/* Pricing */}
            <section className="space-y-6">
              <h2 className="text-center text-2xl font-semibold">定价</h2>

              <Card className="p-6">
                <h3 className="mb-4 font-semibold">Shadcncraft 包含什么</h3>
                <div className="grid gap-7 md:grid-cols-2">
                  <div className="space-y-4">
                    <ul className="space-y-2" role="list">
                      {FIGMA_CONSTANTS.features.map((feature, index) => (
                        <li key={index} className="flex items-center gap-1.5">
                          <Check className="h-4 w-4 text-green-600" aria-hidden="true" />
                          <span className="text-sm">{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-auto space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-end gap-1">
                        <span className="text-5xl font-semibold">
                          ¥{FIGMA_CONSTANTS.priceCny}
                        </span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button className="flex-1" onClick={handleGetStarted}>
                        开始使用
                      </Button>
                      <Link
                        href={FIGMA_CONSTANTS.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button variant="outline" className="gap-2">
                          <FigmaIcon className="h-4 w-4" />
                          预览
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              </Card>
              <p className="text-muted-foreground text-center text-xs">价格以人民币计</p>
            </section>
          </div>
        </main>
      </div>
    </>
  );
}
