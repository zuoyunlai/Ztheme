"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { AI_GENERATE_FREE_LIMIT } from "@/lib/constants";
import { faqJsonLd, serializeJsonLd } from "@/lib/json-ld";
import { motion } from "motion/react";

const faqs = [
  {
    question: "Ztheme 是什么？",
    answer:
      "Ztheme 是一套可视化的设计系统编辑器：在界面上调好配色、字体、圆角与阴影，实时预览效果，再把主题导出到任何 Tailwind 项目里。shadcn/ui 是它的最佳拍档之一，但不是唯一选择。",
  },
  {
    question: "免费吗？",
    answer:
      "核心编辑与导出完全免费：全部内置预设、品牌 token、对比度与 CJK 校验、CSS 与 registry 导出都不收费。AI 生成需要登录，提供 " +
      AI_GENERATE_FREE_LIMIT +
      " 次免费额度。",
  },
  {
    question: "AI 功能怎么收费？",
    answer:
      "主题编辑、保存、导出、对比度校验与 CLI 始终免费。AI 功能先用免费额度（生成主题 3 次，其余辅助功能各 1 次），用完后可用支付宝购买积分包继续，按次扣积分。",
  },
  {
    question: "积分包怎么用？",
    answer:
      "积分包在定价页购买，档位与价格以支付宝“即刻收”小程序配置为准；积分可加购累加，生成主题 10 积分/次、从网页提取主题 5 积分/次、其余辅助 AI 各 1 积分/次。",
  },
  {
    question: "主题怎么验证？",
    answer:
      "每套主题都有对比度、规则（与令牌一致）和 CJK 三项判定。公开主题可以打开审计报告，也可以把 verified / unverified / failing 三态徽章嵌进 README。",
  },
  {
    question: "有命令行或 CI 吗？",
    answer:
      "有。ztheme-cli 可以在本地或 CI 检查设计漂移、扫描页面契约，判定与站点同一套；用法见 /cli。",
  },
  {
    question: "支持 Tailwind v4 吗？",
    answer:
      "支持！我们同时支持 Tailwind CSS v3 与 v4，并提供 OKLCH、HSL 等色彩格式。",
  },
  {
    question: "能用在已有项目里吗？",
    answer:
      "当然可以，把生成的 CSS 变量或 registry 命令接进项目即可。",
  },
  {
    question: "可以自己部署吗？",
    answer:
      "可以。项目开源（Apache-2.0），支持真实 Postgres 或本地 PGlite，按 README 部署即可。",
  },
];

export function FAQ() {
  return (
    <section id="faq" className="w-full py-24 md:py-32">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd(faqs)) }}
      />
      <div className="container mx-auto px-4 md:px-6">
        <div className="grid lg:grid-cols-12 gap-12">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="lg:col-span-4"
          >
            <h2 className="text-3xl md:text-5xl font-bold tracking-normal mb-6">
              常见问题
            </h2>
            <p className="text-muted-foreground text-lg mb-8">
              有疑问？这里都有答案。如果没找到你想要的内容，欢迎直接联系我们。
            </p>
            <div className="text-sm text-muted-foreground">
              <p>联系我们： <a href="mailto:zuoyunlai@outlook.com" className="text-primary underline">zuoyunlai@outlook.com</a></p>
            </div>
          </motion.div>

          <div className="lg:col-span-8">
            <Accordion type="single" collapsible className="w-full space-y-4">
              {faqs.map((faq, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.3, delay: i * 0.05 }}
                >
                  <AccordionItem value={`item-${i}`} className="border-[length:var(--border-width)] rounded-lg px-4 bg-muted/20">
                    <AccordionTrigger className="hover:no-underline text-lg font-medium py-6">
                      {faq.question}
                    </AccordionTrigger>
                    <AccordionContent className="text-muted-foreground pb-6 text-base">
                      {faq.answer}
                    </AccordionContent>
                  </AccordionItem>
                </motion.div>
              ))}
            </Accordion>
          </div>
        </div>
      </div>
    </section>
  );
}
