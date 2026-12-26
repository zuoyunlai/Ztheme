"use client";

import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Heart } from "lucide-react";

import { formatShortDate } from "@/utils/format-date";
import { themeTagLabel } from "@/utils/theme-tag-labels";
import { licenseShortLabel, sourceHostOf } from "@/utils/license-id";
import { ExternalLink } from "lucide-react";

import { useTheme } from "@/components/theme-provider";
import { useToggleLike } from "@/hooks/themes";
import { useSessionGuard } from "@/hooks/use-guards";
import { usePostLoginAction } from "@/hooks/use-post-login-action";
import { ThemePreview } from "@/components/theme-preview";
import type { CommunityTheme } from "@/types/community";
import Link from "next/link";

interface CommunityThemeCardProps {
  theme: CommunityTheme;
  onPreview: (theme: CommunityTheme) => void;
}

export function CommunityThemeCard({ theme, onPreview }: CommunityThemeCardProps) {
  const { theme: currentTheme } = useTheme();
  const toggleLike = useToggleLike();
  const { checkValidSession } = useSessionGuard();

  usePostLoginAction("LIKE_THEME", (data?: { communityThemeId: string }) => {
    if (data?.communityThemeId === theme.id) {
      toggleLike.mutate(theme.id);
    }
  });

  const handleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (
      !checkValidSession("signin", "LIKE_THEME", {
        communityThemeId: theme.id,
      })
    ) {
      return;
    }

    toggleLike.mutate(theme.id);
  };

  const authorInitials = theme.author.name
    ?.split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const publishedDate = formatShortDate(theme.publishedAt);
  // 来源只显示 host：卡片宽度有限，完整 URL 放 title 与 href
  const sourceHost = sourceHostOf(theme.sourceUrl);

  return (
    <div className="group">
      <div className="relative h-44 w-full">
        <Link
          href={`/themes/${theme.themeId}`}
          aria-label={`查看 ${theme.name} 主题`}
          className="block h-full w-full overflow-hidden rounded-xl border-[length:var(--border-width)] shadow-sm transition-all duration-200 group-hover:border-foreground/20 group-hover:shadow-md"
        >
        <ThemePreview
          styles={theme.styles[currentTheme]}
          name={theme.name}
          className="transition-transform duration-300 group-hover:scale-102"
        />
        {theme.tags.length > 0 && (
          <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1">
            {theme.tags.slice(0, 2).map((tag) => (
              <Badge
                key={tag}
                className="border-0 bg-background/80 px-1.5 py-0 text-[10px] text-foreground shadow-sm backdrop-blur-sm"
              >
                {themeTagLabel(tag)}
              </Badge>
            ))}
            {theme.tags.length > 2 && (
              <Badge className="border-0 bg-background/80 px-1.5 py-0 text-[10px] text-foreground shadow-sm backdrop-blur-sm">
                +{theme.tags.length - 2}
              </Badge>
            )}
          </div>
        )}
        {/* 许可角标：与主题页同一套文案，不从列表里藏起来 */}
        <div className="pointer-events-none absolute top-2 right-2">
          <Badge className="border-0 bg-background/80 px-1.5 py-0 text-[10px] text-foreground shadow-sm backdrop-blur-sm">
            {licenseShortLabel(theme.license)}
          </Badge>
        </div>
        </Link>
        <button
          type="button"
          onClick={() => onPreview(theme)}
          aria-label={`预览 ${theme.name} 主题`}
          className="bg-background/85 text-foreground hover:bg-background absolute right-2 bottom-2 rounded-[var(--radius-cta)] border-[length:var(--border-width)] px-2.5 py-1 text-xs font-medium shadow-sm backdrop-blur-sm"
        >
          预览
        </button>
      </div>

      <div className="flex items-start justify-between gap-2 px-1 pt-2">
        <div className="min-w-0 flex-1">
          <div className="mt-1 flex items-center gap-3">
            <div className="flex min-w-0 max-w-[120px] items-center gap-1.5">
              <Avatar className="h-4 w-4 shrink-0">
                {theme.author.image && (
                  <AvatarImage
                    src={theme.author.image}
                    alt={theme.author.name}
                  />
                )}
                <AvatarFallback className="text-[8px]">
                  {authorInitials}
                </AvatarFallback>
              </Avatar>
              <span className="truncate text-xs text-muted-foreground">
                {theme.author.name}
              </span>
            </div>
            <span className="text-xs text-muted-foreground/60">
              {publishedDate}
            </span>
            {sourceHost && (
              <a
                href={theme.sourceUrl ?? undefined}
                title={"来源：" + (theme.sourceUrl ?? "")}
                target="_blank"
                rel="noreferrer noopener"
                onClick={(event) => event.stopPropagation()}
                className="text-muted-foreground hover:text-foreground inline-flex min-w-0 items-center gap-0.5 text-xs underline-offset-2 hover:underline"
              >
                <ExternalLink className="size-3 shrink-0" />
                <span className="truncate">{sourceHost}</span>
              </a>
            )}
          </div>
        </div>
        <button
          onClick={handleLike}
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-[var(--radius-cta)] px-2.5 py-1 text-xs font-medium transition-colors",
            theme.isLikedByMe
              ? "bg-red-500/10 text-red-500"
              : "text-muted-foreground hover:bg-accent hover:text-foreground"
          )}
        >
          <Heart
            className={cn(
              "h-3.5 w-3.5",
              theme.isLikedByMe && "fill-current"
            )}
          />
          {theme.likeCount > 0 && <span>{theme.likeCount}</span>}
        </button>
      </div>
    </div>
  );
}
