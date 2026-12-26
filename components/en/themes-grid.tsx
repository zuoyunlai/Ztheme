import Link from "next/link";

import { ThemePreview } from "@/components/theme-preview";
import type { ThemeStyleProps } from "@/types/theme";
import { defaultPresets } from "@/utils/theme-presets";

export function ThemesGrid({ limit }: { limit?: number }) {
  const entries = Object.entries(defaultPresets);
  const visible = typeof limit === "number" ? entries.slice(0, limit) : entries;

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-5">
      {visible.map(([slug, preset]) => {
        const name = preset.label ?? slug;
        return (
          <Link key={slug} href={`/en/themes/${slug}`} className="group space-y-2">
            <div className="relative h-40 overflow-hidden rounded-xl border-[length:var(--border-width)] shadow-sm transition-all group-hover:border-foreground/20 group-hover:shadow-md">
              <ThemePreview styles={preset.styles.light as ThemeStyleProps} name={name} />
            </div>
            <div className="flex items-center justify-between gap-2 px-1 text-sm">
              <span className="truncate font-medium">{name}</span>
              <span className="text-muted-foreground shrink-0 text-xs">{slug}</span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
