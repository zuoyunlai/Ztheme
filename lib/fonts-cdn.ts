// 字体 CSS 主机（唯一真源）。
//
// 此前 buildFontCssUrl 在 utils/fonts/google-fonts.ts 与 components/theme-script.tsx
// 里各写一遍，都硬编码 fonts.googleapis.com。默认改为境内可用的镜像
// fonts.googleapis.cn（实测与官方返回一致），并允许用环境变量覆盖：
//   NEXT_PUBLIC_FONT_CSS_ORIGIN="https://fonts.googleapis.com"
// 用 NEXT_PUBLIC_ 前缀是因为首屏内联脚本与客户端代码都要读到同一个值。
export const FONT_CSS_ORIGIN =
  process.env.NEXT_PUBLIC_FONT_CSS_ORIGIN ?? "https://fonts.googleapis.cn";

export function buildFontCssUrl(family: string, weights: string[] = ["400"]): string {
  const encodedFamily = encodeURIComponent(family);
  const weightsParam = weights.join(";");
  return `${FONT_CSS_ORIGIN}/css2?family=${encodedFamily}:wght@${weightsParam}&display=swap`;
}
