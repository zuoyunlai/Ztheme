import { ImageResponse } from "next/og";

import { getPublicTheme } from "@/actions/themes";
import { isThemeNotFound } from "@/lib/error-identity";
import { normalizeThemeId } from "@/lib/theme-path";
import type { ThemeStyles } from "@/types/theme";
import { defaultPresets } from "@/utils/theme-presets";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

export const runtime = "nodejs";

const size = {
  width: 1200,
  height: 630,
};

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ themeId: string }> }
) {
  const { themeId } = await params;
  const slug = normalizeThemeId(themeId);
  const preset = defaultPresets[slug];

  let theme: { name: string; styles: ThemeStyles } | null = preset
    ? { name: preset.label ?? slug, styles: preset.styles as ThemeStyles }
    : null;

  if (!theme) {
    try {
      const published = await getPublicTheme(slug);
      theme = {
        name: published.name ?? published.id,
        styles: published.styles as ThemeStyles,
      };
    } catch (error) {
      if (!isThemeNotFound(error)) {
        console.warn("[og] theme data read failed:", error);
      }
      theme = null;
    }
  }

  const safeLight = theme ? sanitizeStylesForExport(theme.styles).light : undefined;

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
          <div style={{ fontSize: 32, opacity: 0.8, marginBottom: "10px" }}>Ztheme</div>
          <div style={{ fontSize: 80, fontWeight: "bold", textAlign: "center" }}>
            {themeName}
          </div>
        </div>

        <div
          style={{
            height: "60%",
            display: "flex",
            flexDirection: "row",
            width: "100%",
          }}
        >
          <div
            style={{
              flex: 1,
              background: primaryColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />
          <div
            style={{
              flex: 1,
              background: secondaryColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />
          <div
            style={{
              flex: 1,
              background: accentColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />
          <div
            style={{
              flex: 1,
              background: mutedColor,
              borderTopLeftRadius: "16px",
              borderTopRightRadius: "16px",
            }}
          />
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
    { ...size }
  );
}
