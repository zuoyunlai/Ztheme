import { PaginatedFontsResponse } from "@/types/fonts";
import { FALLBACK_FONTS } from "@/utils/fonts";
import { CJK_FONTS, SYSTEM_CJK_FONTS } from "@/lib/cjk-fonts";
import { jsonError } from "@/lib/error-response";
import { createLogger } from "@/lib/logger";
import { enforceIpRateLimit } from "@/lib/route-rate-limit";
import { logError } from "@/lib/shared";
import { fetchGoogleFonts } from "@/utils/fonts/google-fonts";
import { unstable_cache } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

const logger = createLogger("google-fonts");

const cachedFetchGoogleFonts = unstable_cache(fetchGoogleFonts, ["google-fonts-catalogue"], {
  tags: ["google-fonts-catalogue"],
});

export async function GET(request: NextRequest) {
  const limited = await enforceIpRateLimit(request, {
    bucket: "google-fonts",
    limit: 120,
    globalLimit: 600,
    windowSeconds: 60,
  });
  if (limited) return limited;

  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("q")?.toLowerCase() || "";
    const category = searchParams.get("category")?.toLowerCase();
    // 分页参数只接受正整数：负数/小数/NaN 回落到默认值，避免 slice 按「倒数」切片
    const rawLimit = Math.floor(Number(searchParams.get("limit")));
    const rawOffset = Math.floor(Number(searchParams.get("offset")));
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;
    const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? rawOffset : 0;

    let googleFonts = FALLBACK_FONTS;

    try {
      googleFonts = await cachedFetchGoogleFonts(process.env.GOOGLE_FONTS_API_KEY);
    } catch (error) {
      logger.error("获取 Google Fonts 失败", { error: error instanceof Error ? error.message : String(error) });
    }

    // Filter fonts based on search query and category
    const matchesQuery = (font: { family: string; label?: string }) => {
      if (!query) return true;
      return [font.family, font.label ?? ""].join(" ").toLowerCase().includes(query);
    };

    // 中文字体不按 category 过滤：一个字体槽只能选一个类别，而「中文手写/标题」
    // 类字体在 无衬线/衬线/等宽 三个槽里都没有入口，用户会以为字体没加上。
    // 所以只要匹配搜索词，11 款中文就在每个槽里都能看到。
    // 中文在前：先自带的网页字体，再系统字体，最后才是拉丁
    const cjkMatching = [...CJK_FONTS, ...SYSTEM_CJK_FONTS].filter(matchesQuery);

    // 拉丁字体仍按中文分类逻辑过滤（沿用 Google 目录的 category）
    const latinMatching = googleFonts.filter((font) => {
      if (!matchesQuery(font)) return false;
      if (category && category !== "all") return font.category === category;
      return true;
    });

    const filteredFonts = [...cjkMatching, ...latinMatching];

    const paginatedFonts = filteredFonts.slice(offset, offset + limit);

    const response: PaginatedFontsResponse = {
      fonts: paginatedFonts,
      total: filteredFonts.length,
      offset,
      limit,
      hasMore: offset + limit < filteredFonts.length,
    };

    return NextResponse.json(response);
  } catch (error) {
    logError(error as Error, { route: "/api/google-fonts" });
    return jsonError("UNKNOWN_ERROR", "Failed to fetch fonts", undefined, 500);
  }
}
