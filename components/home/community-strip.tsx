"use client";

import Link from "next/link";
import { ArrowRight, Heart } from "lucide-react";

import { ThemePreview } from "@/components/theme-preview";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCommunityThemes } from "@/hooks/themes";
import { formatCompactNumber } from "@/utils/format";

/** 真实社区主题，替代原先的虚构评价位。 */
export function CommunityStrip() {
  const { theme: mode } = useTheme();
  const { data, isLoading } = useCommunityThemes("popular");
  const themes = data?.pages.flatMap((page) => page.themes).slice(0, 6) ?? [];

  return (
    <section id="community" className="w-full py-20 md:py-28">
      <div className="container mx-auto space-y-8 px-4 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <h2 className="text-3xl font-bold tracking-tight md:text-4xl">来自社区的真实主题</h2>
            <p className="text-muted-foreground">
              由用户发布、带审计结果的主题；点开就能看到颜色、规则与字体回退。
            </p>
          </div>
          <Link
            href="/community"
            className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
          >
            浏览全部
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading ? (
            Array.from({ length: 3 }, (_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-40 w-full rounded-xl" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))
          ) : themes.length === 0 ? (
            <div className="col-span-full space-y-4 rounded-xl border-[length:var(--border-width)] border-dashed p-10 text-center">
              <p className="text-muted-foreground text-sm">
                社区还没有公开主题。发布你的第一套，或者先在编辑器里用内置预设。
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button asChild size="sm">
                  <Link href="/editor/theme">打开编辑器</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/community">看看社区</Link>
                </Button>
              </div>
            </div>
          ) : (
            themes.map((theme) => (
                <Link
                  key={theme.id}
                  href={`/themes/${theme.themeId}`}
                  className="group space-y-2"
                >
                  <div className="relative h-40 w-full overflow-hidden rounded-xl border-[length:var(--border-width)] shadow-sm transition-all duration-200 group-hover:border-foreground/20 group-hover:shadow-md">
                    <ThemePreview
                      styles={theme.styles[mode]}
                      name={theme.name}
                      className="transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{theme.name}</span>
                    <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1 text-xs">
                      <Heart className="size-3" />
                      {formatCompactNumber(theme.likeCount)}
                    </span>
                  </div>
                  <p className="text-muted-foreground truncate text-xs">
                    {theme.author.name || "匿名用户"}
                  </p>
                </Link>
              ))
          )}
        </div>
      </div>
    </section>
  );
}
