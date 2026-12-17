import { presetDisplayName } from "@/utils/preset-names";
import { isVerifiedPreset } from "@/utils/preset-verified";
import { defaultPresets } from "@/utils/theme-presets";
import { publicCacheHeaders } from "@/lib/http-cache";
import { SITE_URL } from "@/lib/site";

/**
 * 绝对地址只用配置的站点地址。
 *
 * 之前未配置时回退到请求 Host：响应又是 public 缓存，伪造 Host 可把「给 agent
 * 看的主题目录」污染成攻击者域名。部署方应设 NEXT_PUBLIC_SITE_URL / BASE_URL；
 * 未配置时回落到 SITE_URL 的 localhost 默认值，至少不可被请求头控制。
 */
function resolveOrigin(): string {
  return SITE_URL.replace(/\/$/, "");
}

/**
 * /llms.txt：给 AI 助手看的目录级索引。
 *
 * 设计前提：**不依赖任何 CLI 或 MCP**。任何能发 HTTP 请求的 agent 都能直接读，
 * 拿到的就是主题 JSON 的地址，不需要装 shadcn、不需要配置 MCP 服务器。
 */

const KEY_TOKENS = ["background", "foreground", "primary", "primary-foreground", "radius"] as const;

export async function GET() {
  const SITE = resolveOrigin();

  const rows = Object.entries(defaultPresets).map(([slug, preset]) => {
    const light = preset.styles.light as Record<string, string>;
    const parts = KEY_TOKENS.map((k) => k + "=" + String(light[k] ?? "-"));
    return (
      "- 【" +
      presetDisplayName(slug, preset.label) +
      "】" +
      slug +
      "（" +
      preset.label +
      "）" +
      "｜" +
      parts.join("｜") +
      "｜" +
      (isVerifiedPreset(slug) ? "verified ✓" : "unverified") +
      "｜结论 " +
      SITE +
      "/r/themes/" +
      slug +
      "/verified" +
      "｜JSON " +
      SITE +
      "/r/themes/" +
      slug +
      "｜规则 " +
      SITE +
      "/r/themes/" +
      slug +
      "/rules"
    );
  });

  const body = [
    "# Ztheme 主题库",
    "",
    "> " +
      Object.keys(defaultPresets).length +
      " 套 shadcn/ui 兼容主题。纯 HTTP 可读，不需要安装任何命令行工具，也不依赖 shadcn 的 MCP。",
    "",
    "## 怎么用",
    "",
    // R-12：完整索引（registry.json）约 300KB、≈9 万 token，agent 直抓会撑爆上下文。
    // 因此按「体积从小到大」把入口排好，并在每一层写清什么时候该用它。
    "- 轻量主题索引（**先看这个**，< 8KB，含主色与圆角）：" + SITE + "/r/themes/index.json",
    "- 单个主题（挑定一套后取它的完整令牌）：" + SITE + "/r/themes/<slug>",
    "- 设计令牌（DTCG，给 Figma / Style Dictionary）：" + SITE + "/r/themes/<slug>/tokens",
    "- 扁平令牌（给脚本：下划线键 + hex/rgb/hsl/oklch 投影）：" + SITE + "/r/themes/<slug>/tokens.flat",
    "- 全部主题的令牌清单（约 11KB）：" + SITE + "/llms-full.txt",
    "- 完整注册表（含每套的全部 cssVars，**约 300KB、≈9 万 token，通常不需要**）：" +
      SITE +
      "/r/themes/registry.json",
    "- 只要一套主题的令牌就别抓 registry.json——按上面的单主题地址取，体积差三个数量级。",
    "- 变量形态：CSS 变量（--background、--foreground、--primary …），亮暗各一套",
    "- 用法规则：/r/themes/<slug>/rules（constraints[].level=hard 是脚本可复算的断言，advisory 是建议，别混）",
    "- 一页规格卡（定位 + 令牌 + 两级约束 + 用法）：" + SITE + "/r/themes/<slug>/card",
    "  source=curated 表示人工编写（3 套），source=derived 表示由令牌派生（39 套），两者都可直接用",
    "- 场景契约（每个场景必须出现的 token 与禁止的硬编码色）：" + SITE + "/r/scenes",
    "- 可安装营销场景块：npx shadcn add " + SITE + "/r/scenes/marketing",
    "- 命令行工具（可选，不装也能用 HTTP 读取）：" + SITE + "/cli",
    "",
    "## 主题",
    "",
    ...rows,
    "",
    "## 说明",
    "",
    "- 主题 JSON 是纯数据，读取它不需要 shadcn 客户端。",
    "- 要把主题写进项目，把 JSON 里的 CSS 变量覆盖到你的 globals.css 即可。",
    "",
  ].join("\n");

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...publicCacheHeaders(3600),
    },
  });
}
