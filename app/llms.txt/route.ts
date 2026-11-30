import { defaultPresets } from "@/utils/theme-presets";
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
      "- 【" + preset.label + "】" + slug + "｜" + parts.join("｜") +
      "｜JSON " + SITE + "/r/themes/" + slug +
      "｜规则 " + SITE + "/r/themes/" + slug + "/rules"
    );
  });

  const body = [
    "# Ztheme 主题库",
    "",
    "> " + Object.keys(defaultPresets).length + " 套 shadcn/ui 兼容主题。纯 HTTP 可读，不需要安装任何命令行工具，也不依赖 shadcn 的 MCP。",
    "",
    "## 怎么用",
    "",
    // 轻量入口放第一条：registry.json 是 294KB（约 9.2 万 token），只为挑一套主题不值得
    "- 轻量主题索引（先看这个，< 8KB）：" + SITE + "/r/themes/index.json",
    "- 完整索引（含全部 cssVars，体积大）：" + SITE + "/r/themes/registry.json",
    "- 单个主题：" + SITE + "/r/themes/<slug>",
    "- 完整清单与令牌：" + SITE + "/llms-full.txt",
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
      "cache-control": "public, max-age=3600",
    },
  });
}
