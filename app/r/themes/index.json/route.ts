import { NextResponse } from "next/server";

import { buildThemeIndex } from "@/utils/theme-index";
import { publicCacheHeaders } from "@/lib/http-cache";
import { SITE_URL } from "@/lib/site";

/**
 * GET /r/themes/index.json —— 给 agent 的轻量入口（批次 F）。
 *
 * 与 /r/themes/registry.json 的分工：这里只够「挑一套」，体积 < 8KB；
 * registry.json 是完整 cssVars，供需要一次性全量导入的工具用（约 9.2 万 token）。
 */
export const revalidate = 3600;

export async function GET(req: Request) {
  const origin = SITE_URL || new URL(req.url).origin;
  const body = buildThemeIndex(origin);
  return NextResponse.json(body, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      ...publicCacheHeaders(3600),
    },
  });
}
