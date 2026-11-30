"use client";

import { motion } from "motion/react";

const steps = [
  {
    step: "01",
    title: "选择或生成",
    description: "从预设里挑一套，或用图片、提示词让 AI 生成一个起点。",
  },
  {
    step: "02",
    title: "调校 token",
    description: "配色、排版、圆角、阴影与多品牌 token，左边改右边即时预览。",
  },
  {
    step: "03",
    title: "校验",
    description: "对比度、规则断言与 CJK 回退一起判定，问题在导出前暴露。",
  },
  {
    step: "04",
    title: "导出或接入",
    description: "导出 CSS 变量、Tailwind 配置、registry 命令，或接进 CLI 与 CI。",
  },
];

export function HowItWorks() {
  return (
    <section
      id="how-it-works"
      className="w-full py-24 md:py-32 relative overflow-hidden isolate"
    >
      <div className="container mx-auto px-4 md:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-16 gap-6">
           <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="max-w-2xl"
           >
                <h2 className="text-3xl md:text-5xl font-bold tracking-normal mb-4">
                    四步 <br/>
                    <span className="text-primary">从想法到落地</span>
                </h2>
                <p className="text-muted-foreground text-lg md:text-xl max-w-[600px]">
                    选型、调校、校验、接入，每一步都有可复算的结果。
                </p>
           </motion.div>
        </div>

        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.2 }}
              className="relative group"
            >
              <div className="mb-6 relative">
                 <span className="text-8xl font-bold text-muted-foreground/50 group-hover:text-primary/60 transition-colors duration-500 block select-none">
                    {step.step}
                 </span>
                 <div className="absolute bottom-4 left-2 w-12 h-1 bg-primary rounded-full"></div>
              </div>
              <h3 className="text-2xl font-bold mb-3">{step.title}</h3>
              <p className="text-muted-foreground text-lg leading-relaxed">{step.description}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
