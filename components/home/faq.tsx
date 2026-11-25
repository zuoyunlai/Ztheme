import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { motion } from "motion/react";

const faqs = [
  {
    question: "Ztheme 是什么？",
    answer:
      "Ztheme is a visual theme editor for shadcn/ui components. It allows you to customize your theme visually and export the code for your project.",
  },
  {
    question: "免费吗？",
    answer:
      "是的，核心功能完全免费。我们另外提供面向进阶 AI 功能的专业版。",
  },
  {
    question: "专业版包含什么？",
    answer:
      "专业版包含基于图片与提示词的 AI 主题生成，以及多主题云端保存。",
  },
  {
    question: "支持 Tailwind v4 吗？",
    answer:
      "支持！我们同时支持 Tailwind CSS v3 与 v4，并提供 OKLCH、HSL 等色彩格式。",
  },
  {
    question: "能用在已有项目里吗？",
    answer:
      "当然可以，把生成的配置复制进你的项目即可。",
  },
];

export function FAQ() {
  return (
    <section id="faq" className="w-full py-24 md:py-32">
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
                  <AccordionItem value={`item-${i}`} className="border rounded-lg px-4 bg-muted/20">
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
