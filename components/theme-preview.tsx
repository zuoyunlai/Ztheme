"use client";

import { useEffect, useState } from "react";
import { defaultLightThemeStyles } from "@/config/theme";
import { ThemeStyleProps } from "@/types/theme";
import { cn } from "@/lib/utils";
import { extractFontFamily } from "@/utils/fonts";
import { loadGoogleFont } from "@/utils/fonts/google-fonts";
import { buildShadowMap } from "@/utils/theme-apply-core.mjs";

interface ThemePreviewProps {
  styles: ThemeStyleProps;
  name?: string;
  className?: string;
}

export function ThemePreview({ styles, name, className }: ThemePreviewProps) {
  // 缺键回退到主站默认 light 主题，不再维护一份过期的 hex 兜底表
  const resolvedStyles = { ...defaultLightThemeStyles, ...styles } as ThemeStyleProps;
  const fontSans = resolvedStyles["font-sans"];
  const fontFamily = fontSans ? extractFontFamily(fontSans) : null;

  const [fontLoaded, setFontLoaded] = useState(!fontFamily);

  useEffect(() => {
    if (!fontFamily) {
      setFontLoaded(true);
      return;
    }

    if (
      typeof document !== "undefined" &&
      document.fonts?.check(`700 46px "${fontFamily}"`)
    ) {
      setFontLoaded(true);
      return;
    }

    loadGoogleFont(fontFamily);

    document.fonts
      .load(`700 16px "${fontFamily}"`)
      .then(() => setFontLoaded(true))
      .catch(() => setFontLoaded(true));
  }, [fontFamily]);

  const c = {
    bg: resolvedStyles.background,
    primary: resolvedStyles.primary,
    secondary: resolvedStyles.secondary,
    accent: resolvedStyles.accent,
    muted: resolvedStyles.muted,
    fg: resolvedStyles.foreground,
    border: resolvedStyles.border,
    radius: resolvedStyles.radius,
  };

  // 阴影与主站同源（theme-apply-core.mjs），卡片只展示首层
  const boxShadow = buildShadowMap(resolvedStyles)["shadow-sm"]?.split(", ")[0];

  const palette = [c.primary, c.secondary, c.accent, c.muted, c.border, resolvedStyles.card];

  return (
    <div
      className={cn(
        "relative w-full h-full select-none overflow-hidden",
        className
      )}
      style={{
        backgroundColor: c.bg,
        color: c.fg,
      }}
    >
      {/* Color Palette - top right */}
      <div className="absolute top-3 right-3 flex flex-row gap-1.5">
        {palette.map((color, i) => (
          <div
            key={i}
            className="w-3 h-12"
            style={{
              borderRadius: `${parseFloat(c.radius) * 0.75}rem`,
              backgroundColor: color,
              border: color === c.bg ? `1px solid ${c.border}` : undefined,
              boxShadow,
            }}
          />
        ))}
      </div>

      {/* Typography - bottom left */}
      <div
        className="absolute bottom-3 left-4 max-w-[80%] truncate font-medium"
        style={{
          fontSize: "1.5rem",
          color: c.fg,
          fontFamily: fontLoaded ? fontSans || undefined : undefined,
          opacity: fontFamily && !fontLoaded ? 0 : 1,
          transition: "opacity 0.15s ease-in",
        }}
      >
        {name || "Aa"}
      </div>
    </div>
  );
}
