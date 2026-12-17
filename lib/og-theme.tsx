import { ImageResponse } from "next/og";

import { loadThemeDetail, type LoadedThemeDetail } from "@/lib/theme-detail";
import { sanitizeStylesForExport } from "@/utils/theme-value-guard";

export const OG_THEME_SIZE = {
  width: 1200,
  height: 630,
};

/**
 * 主题 OG 图：中英文路由共用同一套取数与画面，仅失败日志文案不同。
 *
 * 只读公开主题（内置预设 + 已发布社区主题）；数据库故障记录 warning 后
 * 退回默认配色，不让 OG 图 500。
 */
export async function renderThemeOgImage(
  themeId: string,
  failureLog: string
): Promise<ImageResponse> {
  let loaded: LoadedThemeDetail | null = null;
  try {
    loaded = await loadThemeDetail(themeId, { allowPrivate: false });
  } catch (error) {
    console.warn(failureLog, error);
  }

  const theme = loaded?.theme ?? null;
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
          <div style={{ fontSize: 80, fontWeight: "bold", textAlign: "center" }}>{themeName}</div>
        </div>

        <div
          style={{
            height: "60%",
            display: "flex",
            flexDirection: "row",
            width: "100%",
          }}
        >
          {[primaryColor, secondaryColor, accentColor, mutedColor, borderColor].map(
            (color, index) => (
              <div
                key={index}
                style={{
                  flex: 1,
                  background: color,
                  borderTopLeftRadius: "16px",
                  borderTopRightRadius: "16px",
                }}
              />
            )
          )}
        </div>
      </div>
    ),
    { ...OG_THEME_SIZE }
  );
}
