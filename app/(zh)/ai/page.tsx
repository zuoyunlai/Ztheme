import { type Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { AIAnnouncement } from "./components/ai-announcement";
import { AIChatHero } from "./components/ai-chat-hero";

export const metadata: Metadata = pageMetadata({
  title: "图片转 shadcn/ui 主题 · AI 生成",
  description:
    "上传图片或描述想法，AI 生成可直接使用的 shadcn/ui 主题：自动给出配色与排版，实时预览并导出 Tailwind CSS 与 CSS 变量。",
  path: "/ai",
  locale: "zh-CN",
  keywords: [
    "AI 主题生成",
    "图片转主题",
    "shadcn/ui 主题",
    "Tailwind CSS",
    "配色生成",
    "设计系统 AI",
  ],
});

export default function AiPage() {
  return (
    <div className="relative isolate container mx-auto flex flex-1 flex-col gap-24 overflow-x-hidden overflow-y-auto px-4 md:px-6">
      {/* AI Chat entry point section */}
      <section className="relative isolate flex flex-col gap-4 pt-28 lg:pt-44">
        <AIAnnouncement />
        <AIChatHero />
      </section>
    </div>
  );
}
