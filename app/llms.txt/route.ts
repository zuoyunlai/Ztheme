import { defaultPresets } from "@/utils/theme-presets";

import { headers } from "next/headers";

/** 优先用配置的站点地址；否则用本次请求的 host 拼绝对地址，避免 agent 拿到相对路径。 */
async function resolveOrigin(): Promise<string> {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return proto + "://" + host;
}

/**
 * /llms.txt：给 AI 助手看的目录级索引。
 *
 * 设计前提：**不依赖任何 CLI 或 MCP**。任何能发 HTTP 请求的 agent 都能直接读，
 * 拿到的就是主题 JSON 的地址，不需要装 shadcn、不需要配置 MCP 服务器。
 */

const KEY_TOKENS = ["background", "foreground", "primary", "primary-foreground", "radius"] as const;

export async function GET() {
  const SITE = await resolveOrigin();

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
