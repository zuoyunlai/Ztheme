import { Footer } from "@/components/footer";
import { AIGenerationCTA } from "@/components/home/ai-generation-cta";
import { AuditProof } from "@/components/home/audit-proof";
import { CTA } from "@/components/home/cta";
import { CommunityStrip } from "@/components/home/community-strip";
import { FAQ } from "@/components/home/faq";
import { Features } from "@/components/home/features";
import { Hero } from "@/components/home/hero";
import { HomeHeader } from "@/components/home/home-header";
import { HowItWorks } from "@/components/home/how-it-works";
import { ProofStrip } from "@/components/home/proof-strip";
import { Toolchain } from "@/components/home/toolchain";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { serializeJsonLd } from "@/lib/json-ld";
import { localeAlternates } from "@/lib/locale-routes";
import { organizationJsonLd, websiteJsonLd } from "@/lib/structured-data";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: localeAlternates("zh-CN", "/"),
};

const softwareApplicationJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "DesignApplication",
  operatingSystem: "Web",
  inLanguage: "zh-CN",
  featureList: [
    "可视化编辑颜色、排版、圆角与阴影",
    "对比度、规则与 CJK 三项主题校验",
    "CSS 变量、Tailwind 配置与 shadcn registry 导出",
    "命令行与 CI 设计漂移检查",
    "公开审计报告与三态徽章",
  ],
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "CNY",
    description: "免费版包含核心编辑、校验与导出功能",
  },
};

export default function Home() {
  return (
    <div className="bg-background text-foreground flex min-h-[100dvh] flex-col items-center justify-items-center">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(softwareApplicationJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd([organizationJsonLd(), websiteJsonLd()]),
        }}
      />
      <HomeHeader />
      <main className="w-full flex-1">
        <Hero />
        <ProofStrip />
        <Features />
        <AuditProof />
        <AIGenerationCTA />
        <Toolchain />
        <CommunityStrip />
        <HowItWorks />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}
