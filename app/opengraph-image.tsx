import { readFile } from "fs/promises";
import { join } from "path";
import { ImageResponse } from "next/og";
import { HOME_OG, SITE_NAME } from "@/lib/site";

export const runtime = "nodejs";

// 首页 OG 图：1200x630，文案来自 lib/site 的 HOME_OG，改文案后分享卡片自动同步。
// 中文字体从 public/fonts 加载：优先衬线（noto-serif-sc-900.ttf）做标题，缺失回退无衬线粗体。
// 注意：必须是静态字体（不含 fvar 表），next/og 底层的 satori 解析可变字体崩溃。
// 当前子集保留 ASCII、常用标点与 GB2312 一级常用字；新增非常用汉字文案时需检查字形覆盖。
export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

// 模块级缓存：serverless 实例存活期间只加载一次字体，避免每次生成重复读盘。
const fontCache = new Map<string, Promise<ArrayBuffer | null>>();
function loadFont(relPath: string): Promise<ArrayBuffer | null> {
  let p = fontCache.get(relPath);
  if (!p) {
    p = (async () => {
      try {
        const buf = await readFile(join(process.cwd(), "public", relPath));
        // Buffer → 独立 ArrayBuffer，避免底层 buffer 共享/偏移问题
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
      } catch {
        return null;
      }
    })();
    fontCache.set(relPath, p);
  }
  return p;
}

export default async function Image() {
  const [serif900, sans400, sans900] = await Promise.all([
    loadFont("fonts/noto-serif-sc-900.ttf"),
    loadFont("fonts/noto-sans-sc-400.ttf"),
    loadFont("fonts/noto-sans-sc-900.ttf"),
  ]);

  // 字体全部缺失时的最后兜底（中文会变豆腐块，仅保证有图）
  if (!serif900 && !sans400 && !sans900) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            background: "#0a0a0a",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 56,
            fontWeight: 700,
          }}
        >
          {SITE_NAME}
        </div>
      ),
      { ...size },
    );
  }

  const titleFamily = serif900 ? "Noto Serif SC" : "Noto Sans SC";

  const fonts: {
    name: string;
    data: ArrayBuffer;
    weight: 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
  }[] = [];
  if (serif900) fonts.push({ name: "Noto Serif SC", data: serif900, weight: 900 });
  if (sans400) fonts.push({ name: "Noto Sans SC", data: sans400, weight: 400 });
  if (sans900) fonts.push({ name: "Noto Sans SC", data: sans900, weight: 900 });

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
          fontFamily: "Noto Sans SC",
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
              fontFamily: titleFamily,
              fontWeight: 900,
              fontSize: 96,
              lineHeight: 1.08,
              letterSpacing: 1,
              color: "#ffffff",
            }}
          >
            {HOME_OG.title} <span style={{ color: "#fafafa" }}>{HOME_OG.titleAccent}</span>
          </div>
          <div style={{ fontSize: 30, fontWeight: 400, color: "#a1a1aa", letterSpacing: 0.3 }}>
            {HOME_OG.subtitle}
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
          {HOME_OG.tag}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
