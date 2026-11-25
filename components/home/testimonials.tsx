"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { motion, useMotionValue, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

// 示例评价（虚构人物）。
//
// 继承自上游的那一版卡片里放的是真实博主的原话与头像，并链到真实推文；fork 改名后
// 继续保留等于把别人的背书挪给 Ztheme，而且其中已有人名下的文案被改成「Ztheme」。
// 因此这里整体换成明确标注的示例文案：人物、账号、内容均为虚构，不上头像、不外链。
// 正式上线前请替换为真实且已获授权的评价。
const testimonials = [
  {
    image: "/testimonials/person-1.webp",
    name: "林知远",
    tag: "linzhiyuan_dev",
    description:
      "用 Ztheme 把配色和字体统一到一套 token 上，改一次全站生效，再也不用手动对十几个 CSS 变量。",
  },
  {
    image: "/testimonials/person-2.webp",
    name: "苏晚",
    tag: "suwan_ui",
    description: "以前调暗色模式要来回截图对比，现在左边改右边立刻看见，十分钟就能定稿。",
  },
  {
    image: "/testimonials/person-3.webp",
    name: "陈墨",
    tag: "chenmo_frontend",
    description: "团队里设计和前端终于说同一种语言了，主题包直接导给他们，不用再贴截图沟通颜色。",
  },
  {
    image: "/testimonials/person-4.webp",
    name: "周韵",
    tag: "zhouyun_design",
    description: "预设够多，先挑一个接近的再微调，比自己从零配一套快太多。",
  },
  {
    image: "/testimonials/person-5.webp",
    name: "何川",
    tag: "hechuan_ts",
    description: "主题导出成 CSS 变量丢进项目就能用，不用装额外的运行时依赖，这点很关键。",
  },
  {
    image: "/testimonials/person-6.webp",
    name: "郑一帆",
    tag: "zhengyifan",
    description: "中文字体回退处理得不错，正文中文不再被浏览器默认的宋体顶掉。",
  },
  {
    image: "/testimonials/person-7.webp",
    name: "许南",
    tag: "xunan_build",
    description: "同事推荐我试的，用了一次就把手上三个项目的主题都迁过来了。",
  },
  {
    image: "/testimonials/person-8.webp",
    name: "唐楚",
    tag: "tangchu_dev",
    description: "开源、能自己部署，改起来没有心理负担，对小团队来说很重要。",
  },
  {
    image: "/testimonials/person-9.webp",
    name: "白露",
    tag: "bailu_design",
    description: "对比度检查救了我一命，颜色稍微压深一点就提示可读性风险。",
  },
  {
    image: "/testimonials/person-10.webp",
    name: "顾行",
    tag: "guxing_web",
    description: "文档不长但该说的都说了，半小时上手，没有绕弯路。",
  },
];

const MarqueeRow = ({
  items,
  reverse = false,
}: {
  items: typeof testimonials;
  reverse?: boolean;
}) => {
  const shouldReduceMotion = useReducedMotion();
  const x = useRef(useMotionValue(0));
  const speed = shouldReduceMotion ? 0 : 20;
  const containerRef = useRef<HTMLDivElement>(null);
  const animationFrame = useRef(0);
  const lastTime = useRef(performance.now());
  const isPaused = useRef(false);
  const [duplicateCount, setDuplicateCount] = useState(2);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    if (typeof window !== "undefined" && containerRef.current) {
      const cardWidth = 400;
      const screenWidth = window.innerWidth;
      const cardsNeeded = Math.ceil(screenWidth / cardWidth) + 3;
      const loopCount = Math.ceil(cardsNeeded / items.length);
      setDuplicateCount(loopCount);

      const totalWidth = cardWidth * items.length * loopCount;
      setContainerWidth(totalWidth);
      x.current.set(reverse ? -totalWidth / 2 : 0);
    }
  }, [items.length, reverse]);

  useEffect(() => {
    if (shouldReduceMotion) return;

    const animate = (time: number) => {
      const delta = time - lastTime.current;
      lastTime.current = time;

      if (!isPaused.current && containerRef.current) {
        const direction = reverse ? 1 : -1;
        const distance = (speed * delta * direction) / 1000;
        const currentX = x.current.get();

        let newX = currentX + distance;

        if (reverse && newX >= 0) {
          newX = -containerWidth / 2;
        } else if (!reverse && Math.abs(newX) >= containerWidth / 2) {
          newX = 0;
        }

        x.current.set(newX);
      }

      animationFrame.current = requestAnimationFrame(animate);
    };

    animationFrame.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animationFrame.current);
  }, [containerWidth, reverse, shouldReduceMotion, speed]);

  const pause = () => (isPaused.current = true);
  const resume = () => {
    lastTime.current = performance.now();
    isPaused.current = false;
  };

  const repeatedItems = Array(duplicateCount)
    .fill(null)
    .flatMap(() => items);

  return (
    <div
      className="relative w-full overflow-hidden py-2"
      style={{
        maskImage:
          "linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)",
      }}
    >
      <motion.div
        ref={containerRef}
        style={{ x: x.current }}
        onMouseEnter={pause}
        onMouseLeave={resume}
        className={`flex w-max items-stretch gap-4 ${reverse ? "flex-row-reverse" : ""}`}
      >
        {repeatedItems.map((testimonial, i) => (
          <Card
            key={i}
            className="border-border/40 from-card to-card/50 hover:border-primary/20 group focus-within:ring-primary max-h-[240px] w-full max-w-[420px] min-w-[260px] overflow-hidden border bg-gradient-to-b backdrop-blur transition-all focus-within:ring-2 focus-within:ring-offset-2 hover:shadow-lg sm:max-w-[400px] sm:min-w-[300px]"
          >
            <div className="h-full rounded-lg">
              <CardContent className="flex h-full w-[300px] flex-col gap-4 p-4 md:w-[400px]">
                <div className="flex items-center gap-3">
                  <Avatar className="h-12 w-12">
                    <AvatarImage src={testimonial.image} alt={testimonial.name} loading="lazy" />
                    <AvatarFallback className="bg-primary text-primary-foreground text-lg font-semibold">
                      {testimonial.name.charAt(0)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h3 className="text-foreground text-xl font-semibold">{testimonial.name}</h3>
                    <p className="text-muted-foreground text-sm">@{testimonial.tag}</p>
                  </div>
                </div>
                <p className="text-foreground line-clamp-4 overflow-hidden text-ellipsis whitespace-pre-wrap md:line-clamp-5">
                  {testimonial.description}
                </p>
              </CardContent>
            </div>
          </Card>
        ))}
      </motion.div>
    </div>
  );
};

// Testimonials Main Section
export function Testimonials() {
  return (
    <section id="testimonials" className="relative isolate w-full py-20 md:py-32">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(from_var(--primary)_r_g_b_/_0.03),transparent_70%)]" />

      <div className="container mx-auto px-4 md:px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="mb-16 flex flex-col items-center justify-center space-y-4 text-center"
        >
          <h2 className="text-3xl font-bold tracking-normal md:text-5xl lg:text-6xl">
            深受 <span className="text-primary font-serif italic">开发者喜爱</span>
          </h2>
          <p className="text-muted-foreground max-w-[600px] text-lg md:text-xl">
            加入正在打造精美界面的开发者。
          </p>
          <p className="text-muted-foreground/70 max-w-[600px] text-xs">
            下方为示例文案（虚构人物），正式上线前请替换为真实且已获授权的评价。
          </p>
        </motion.div>

        {/* 🚀 Two Marquee Rows */}
        <div className="flex flex-col gap-y-0">
          <MarqueeRow items={testimonials.slice(0, 5)} reverse={false} />
          <MarqueeRow items={testimonials.slice(5, 10)} reverse={true} />
        </div>
      </div>
    </section>
  );
}
