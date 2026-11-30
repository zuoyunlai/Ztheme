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

const softwareApplicationJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "DesignApplication",
  operatingSystem: "Web",
  inLanguage: "zh-CN",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "CNY",
    description: "免费版包含核心编辑与导出功能",
  },
};

export default function Home() {
  return (
    <div className="bg-background text-foreground flex min-h-[100dvh] flex-col items-center justify-items-center">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(softwareApplicationJsonLd).replace(/</g, "\\u003c"),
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
