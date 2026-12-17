import { presetDisplayName } from "@/utils/preset-names";
import { defaultPresets } from "@/utils/theme-presets";
import { publicCacheHeaders } from "@/lib/http-cache";
import { SITE_URL } from "@/lib/site";

/** 绝对地址只用配置的站点地址，不信任请求 Host（响应可被公共缓存）。 */
function resolveOrigin(): string {
  return SITE_URL.replace(/\/$/, "");
}

/**
 * /llms-full.txt：一次性给全文——每个主题的亮暗主要令牌都摊开。
 * 同样不依赖 CLI/MCP，agent 读这一个文件就能直接生成代码。
 */

const TOKENS = [
  "background",
  "foreground",
  "card",
  "popover",
  "primary",
  "primary-foreground",
  "secondary",
  "accent",
  "muted",
  "muted-foreground",
  "border",
  "input",
  "ring",
  "radius",
  "font-sans",
  "font-serif",
  "font-mono",
] as const;

export async function GET() {
  const SITE = resolveOrigin();
  const blocks: string[] = [];
  for (const [slug, preset] of Object.entries(defaultPresets)) {
    const lines: string[] = [
      "## " + presetDisplayName(slug, preset.label) + "（" + preset.label + " / " + slug + "）",
      "",
    ];
    for (const mode of ["light", "dark"] as const) {
      const styles = preset.styles[mode] as Record<string, string>;
      lines.push("### " + mode);
      for (const k of TOKENS) {
        const v = styles[k];
        if (v === undefined || v === null || String(v).length === 0) continue;
        lines.push("--" + k + ": " + String(v) + ";");
      }
      lines.push("");
    }
    lines.push("json: " + SITE + "/r/themes/" + slug, "");
    blocks.push(lines.join("\n"));
  }

  const body = [
    "# Ztheme 全量主题令牌",
    "",
    "> " + Object.keys(defaultPresets).length + " 套主题的亮暗令牌。可直接粘成 :root 与 .dark 两段。",
    "",
    ...blocks,
  ].join("\n");

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...publicCacheHeaders(3600),
    },
  });
}
