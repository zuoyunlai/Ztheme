import { ImageResponse } from "next/og";
import { getPublicTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { resolvePresetTheme } from "@/lib/preset-theme";
import { normalizeThemeId } from "@/lib/theme-path";
import type { ThemeStyles } from "@/types/theme";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

// Image metadata
export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

// Dynamic route params：Next 16 起 opengraph-image 的 params 是 Promise
export default async function Image({
  params,
}: {
  params: Promise<{ themeId: string }>;
}) {
  const { themeId } = await params;
  // 内置预设不是数据库行：先按预设解析，再回退到已发布社区主题。
  // 此前直接调 getPublicTheme，42 套预设的 OG 图全部 500。
  let theme: { name: string; styles: ThemeStyles } | null = resolvePresetTheme(themeId);
  if (!theme) {
    try {
      const published = await getPublicTheme(normalizeThemeId(themeId));
      theme = { name: published.name, styles: published.styles as ThemeStyles };
    } catch (error) {
      // 「主题不存在」是正常输入；数据库故障要留下信号，不能静默出默认图。
      if (!isThemeNotFound(error)) {
        console.warn("[og] 主题数据读取失败：", error);
      }
      theme = null;
    }
  }
  // 配色来自用户主题：先过滤掉 url()/声明逃逸等值，再交给 OG 渲染器
  const safeLight = theme
    ? sanitizeStylesForExport(theme.styles).light
    : undefined;

  // Set default colors if theme doesn't exist
  const primaryColor = safeLight?.primary || "#000000";
  const secondaryColor = safeLight?.secondary || "#ffffff";
  const accentColor = safeLight?.accent || "#0070f3";
  const mutedColor = safeLight?.muted || "#f5f5f5";
  const borderColor = safeLight?.border || "#e5e5e5";
  const backgroundColor = safeLight?.background || "#ffffff";
  const foregroundColor = safeLight?.foreground || "#000000";
  const themeName = theme?.name || "Theme";

  return new ImageResponse(
    (
      <div
        style={{
          background: backgroundColor,
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          color: foregroundColor,
        }}
      >
        {/* Top section for theme name */}
        <div
          style={{
            height: "40%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            style={{
              fontSize: 32,
              opacity: 0.8,
              marginBottom: "10px",
            }}
          >
            Ztheme
          </div>
          <div
            style={{
              fontSize: 80,
              fontWeight: "bold",
              textAlign: "center",
            }}
          >
            {themeName}
          </div>
        </div>

        {/* Bottom section with horizontal color swatches */}
        <div
          style={{
            height: "60%",
            display: "flex",
            flexDirection: "row",
            width: "100%",
          }}
        >
          {/* Primary */}
          <div
            style={{
              flex: 1,
              background: primaryColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />

          {/* Secondary */}
          <div
            style={{
              flex: 1,
              background: secondaryColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />

          {/* Accent */}
          <div
            style={{
              flex: 1,
              background: accentColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />

          {/* Muted */}
          <div
            style={{
              flex: 1,
              background: mutedColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />

          {/* Border */}
          <div
            style={{
              flex: 1,
              background: borderColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
