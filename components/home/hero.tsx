"use client";

import { Button } from "@/components/ui/button";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEditorStore } from "@/store/editor-store";
import { defaultPresets } from "@/utils/theme-presets";
import { ThemePresetButtons } from "@/components/home/theme-preset-buttons";

const presetNames = Object.keys(defaultPresets);

export function Hero() {
  const themeState = useEditorStore((state) => state.themeState);
  const applyThemePreset = useEditorStore((state) => state.applyThemePreset);
  const mode = themeState.currentMode;

  return (
    <section className="relative isolate w-full overflow-hidden bg-background pt-20 pb-32 md:pt-32 md:pb-40">
      {/* Background Effects */}
      <div className="absolute inset-0 -z-10 h-full w-full bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]"></div>


      <div className="container relative z-20 mx-auto px-4 md:px-6">
        <div className="flex flex-col items-center text-center">

          {/* Headline：首屏 LCP 元素不做透明度入场，SSR 即可见 */}
          <h1 className="max-w-4xl bg-gradient-to-br from-foreground via-foreground/90 to-foreground/70 bg-clip-text text-5xl leading-[1.16] font-bold tracking-normal text-transparent sm:text-6xl sm:leading-[1.08] md:text-7xl lg:text-8xl lg:leading-none">
            定制你的{" "}
            <span className="relative inline-block">
              <span className="absolute -inset-1 rounded-lg bg-primary/10 blur-xl opacity-50"></span>
              <span className="relative text-primary inline-flex items-center gap-2 font-serif font-black italic tracking-wide">
                专属风格
              </span>
            </span>
          </h1>

          {/* Description */}
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="mt-6 max-w-2xl text-lg text-muted-foreground md:text-xl leading-relaxed text-balance"
          >
            为任何 Tailwind 项目生成可落地、可验证的主题——设计时生成，提交前验收，升级时不跑偏。无需注册，上手即用。
          </motion.p>

          {/* Buttons */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
            className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row"
          >
            <Link href="/editor/theme">
              <Button
                size="lg"
                className="h-12 min-w-[180px] rounded-[var(--radius-cta)] px-8 text-base shadow-lg transition-all hover:scale-105"
              >
                开始定制
                <ArrowRight className="ml-2 size-4" />
              </Button>
            </Link>
            <a href="/community">
              <Button
                size="lg"
                variant="outline"
                className="h-12 min-w-[180px] rounded-[var(--radius-cta)] border-primary/20 bg-background/50 px-8 text-base backdrop-blur-sm transition-all hover:bg-accent/50 hover:border-primary/50"
              >
                浏览社区
              </Button>
            </a>
            <Link href="/render-check">
              <Button
                size="lg"
                variant="outline"
                className="h-12 min-w-[180px] rounded-[var(--radius-cta)] border-primary/20 bg-background/50 px-8 text-base backdrop-blur-sm transition-all hover:bg-accent/50 hover:border-primary/50"
              >
                <ShieldCheck className="mr-1.5 size-4" aria-hidden="true" />
                渲染验收
              </Button>
            </Link>
          </motion.div>

          {/* Features List */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.4 }}
            className="mt-12 flex flex-wrap justify-center gap-x-8 gap-y-4 text-sm text-muted-foreground"
          >
            <div className="flex items-center gap-2">
              <div className="rounded-md bg-primary/10 p-1">
                <Check className="size-3 text-primary" />
              </div>
              <span>实时预览</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="rounded-md bg-primary/10 p-1">
                <Check className="size-3 text-primary" />
              </div>
              <span>{presetNames.length} 套预设</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="rounded-md bg-primary/10 p-1">
                <Check className="size-3 text-primary" />
              </div>
              <span>对比度与 CJK 校验</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="rounded-md bg-primary/10 p-1">
                <Check className="size-3 text-primary" />
              </div>
              <span>导出 CSS 与 registry</span>
            </div>
          </motion.div>

          {/* Proof: presets are not just pretty, they are checked */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.45 }}
            className="mt-8 inline-flex flex-wrap items-center justify-center gap-2 rounded-lg border-[length:var(--border-width)] bg-card/60 px-4 py-1.5 text-xs text-muted-foreground backdrop-blur-sm"
          >
            <span className="size-2 rounded-full bg-emerald-500" />
            <span>每套预设都带对比度、规则与 CJK 判定</span>
            <Link
              href="/themes/modern-minimal/audit"
              className="text-primary font-medium hover:underline"
            >
              查看示例报告
            </Link>
          </motion.div>

          {/* Carousel */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.5 }}
            className="mt-20 w-full max-w-[100vw] overflow-hidden"
          >
            <div className="relative py-1">
              {/* Gradient Masks for Carousel */}
              <div className="absolute left-0 top-0 bottom-0 z-10 w-20 md:w-40 bg-gradient-to-r from-background to-transparent pointer-events-none"></div>
              <div className="absolute right-0 top-0 bottom-0 z-10 w-20 md:w-40 bg-gradient-to-l from-background to-transparent pointer-events-none"></div>

              <ThemePresetButtons
                presetNames={presetNames}
                mode={mode}
                themeState={themeState}
                applyThemePreset={applyThemePreset}
              />
            </div>
          </motion.div>

        </div>
      </div>
    </section>
  );
}
