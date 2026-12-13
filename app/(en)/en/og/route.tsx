import { ImageResponse } from "next/og";

import { HOME_OG_EN, SITE_NAME } from "@/lib/site";

export const runtime = "nodejs";

const size = {
  width: 1200,
  height: 630,
};

export const dynamic = "force-static";

export async function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#0a0a0a",
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 80px",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <svg width={38} height={38} viewBox="0 0 303.92 305.26" fill="none">
            <path
              fill="currentColor"
              d="M148.78 305.26l-32.28 -32.28 -1.45 -131.57c-0.19,-21.64 0.01,-37.19 0.56,-46.91 -5.06,5.66 -11.89,12.9 -20.51,21.71l-61.02 61.62 -34.08 -34.08 143.75 -143.75 29 29 1.85 134.66 -0.78 46.01c12.14,-13.33 19.77,-21.56 22.84,-24.63l71.09 -71.09 36.17 36.17 -155.14 155.14z"
            />
          </svg>
          <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: 0.5 }}>{SITE_NAME}</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              fontWeight: 900,
              fontSize: 96,
              lineHeight: 1.08,
              letterSpacing: 1,
            }}
          >
            {HOME_OG_EN.title} <span style={{ color: "#fafafa" }}>{HOME_OG_EN.titleAccent}</span>
          </div>
          <div style={{ fontSize: 30, fontWeight: 400, color: "#a1a1aa", letterSpacing: 0.3 }}>
            {HOME_OG_EN.subtitle}
          </div>
        </div>

        <div
          style={{
            fontSize: 18,
            fontWeight: 500,
            letterSpacing: 7,
            color: "#71717a",
            textTransform: "uppercase",
          }}
        >
          {HOME_OG_EN.tag}
        </div>
      </div>
    ),
    { ...size }
  );
}
