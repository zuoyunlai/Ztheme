import { BrainCircuit, Code, Contrast, FileCode, Gem, Layers, Paintbrush } from "lucide-react";
import { motion } from "motion/react";

const features = [
  {
    title: "颜色控制",
    description:
      "借助直观的取色器界面，自定义背景色、文字色与边框色。",
    icon: <Paintbrush className="size-6" />,
  },
  {
    title: "排版设置",
    description: "精细调整字号、字重与大小写变换，打造理想观感。",
    icon: <FileCode className="size-6" />,
  },
  {
    title: "Tailwind v4 与 v3",
    description:
      "在 Tailwind 版本之间无缝切换，支持 OKLCH 与 HSL 格式，适配任何基于 CSS 变量的组件库。",
    icon: <Code className="size-6" />,
  },
  {
    title: "细节属性",
    description:
      "细调圆角、间距、阴影等每一项属性。",
    icon: <Layers className="size-6" />,
  },
  {
    title: "对比度检查",
    description:
      "内置对比度检查，按 WCAG 阈值标出按钮与正文的对比度风险。",
    icon: <Contrast className="size-6" />,
  },
  {
    title: "AI 主题生成",
    description:
      "只需一张图片或一段提示词，几秒内生成可直接使用的主题。",
    icon: <BrainCircuit className="size-6" />,
    pro: true,
  },
];

const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
    },
  },
};

const item = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0 },
};

export function Features() {
  return (
    <section id="features" className="relative isolate w-full py-20 md:py-32">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(from_var(--primary)_r_g_b_/_0.03),transparent_70%)]"></div>

      <div className="container mx-auto px-4 md:px-6">
        <div className="grid gap-12 lg:grid-cols-[1fr_2fr]">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="flex flex-col justify-center space-y-4"
          >
            <h2 className="text-3xl font-bold tracking-normal md:text-4xl lg:text-5xl text-left">
              强大的工具， <br className="hidden lg:block" />
              <span className="text-muted-foreground">掌控每一个细节</span>
            </h2>
            <p className="text-muted-foreground max-w-[400px] text-lg">
              掌控设计系统的每一个细节，让你的界面与众不同。
            </p>
          </motion.div>

          <motion.div
            variants={container}
            initial="hidden"
            whileInView="show"
            viewport={{ once: true }}
            className="grid gap-6 sm:grid-cols-2"
          >
            {features.map((feature, i) => (
              <motion.div
                key={i}
                variants={item}
                whileHover={{ y: -5, transition: { duration: 0.2 } }}
              >
                <div className="group h-full rounded-2xl border border-border/40 bg-card/50 p-6 transition-all hover:bg-card hover:shadow-lg">
                    <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      {feature.icon}
                    </div>
                    <h3 className="mb-2 flex items-center gap-2 text-xl font-bold">
                      {feature.title}
                      {feature.pro && (
                        <span className="bg-primary/10 text-primary inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold">
                          <Gem className="size-3" />
                          Pro
                        </span>
                      )}
                    </h3>
                    <p className="text-muted-foreground">{feature.description}</p>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
