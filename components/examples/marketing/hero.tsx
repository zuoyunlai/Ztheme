import { Button } from "@/components/ui/button";
import { PlayIcon } from "lucide-react";

export function Hero() {
  return (
    <section className="py-12 lg:py-20">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-5 lg:gap-16 lg:px-8">
        <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 text-center">
          <span className="border-border bg-background rounded-4xl border-[length:var(--border-width)] px-2 py-0.5 text-xs font-medium">
            新功能上线
          </span>
          <h1 className="text-4xl font-medium tracking-tight text-balance lg:text-6xl">
            更轻松地做出更好的决策
          </h1>
          <p className="text-muted-foreground max-w-xl text-lg text-pretty">
            星海集团的个人 AI 帮你过滤噪音、加快交付、保持专注，不必来回切换。
          </p>
          <div className="flex w-full flex-col gap-2 sm:w-fit sm:flex-row">
            <Button>开始使用</Button>
          </div>
        </div>

        {/* Media showcase container */}
        <div className="bg-muted relative aspect-[5/3] w-full overflow-hidden rounded-xl">
          <img
            src="/examples/marketing/hero.webp"
            alt="产品展示"
            className="size-full object-cover"
          />

          <button
            className="bg-background group absolute inset-0 z-10 m-auto flex size-16 items-center justify-center rounded-full p-3 shadow-2xs"
            aria-label="播放视频"
          >
            <PlayIcon className="size-6 transition-all duration-300 group-hover:scale-110" />
          </button>
        </div>
      </div>
    </section>
  );
}
