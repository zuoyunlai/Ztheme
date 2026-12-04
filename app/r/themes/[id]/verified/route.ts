/**
 * 语义层对外契约的端点（V1）：GET /r/themes/<slug>/verified.json
 *
 * 只读发布器：结论来自构建期生成的 public/r/verified/<slug>.json
 * （scripts/gen-verified.ts，与 verifyTheme 同源）。运行时零计算。
 *
 * 为什么静态化而不是现场算：42 套整套现算只要 6.5ms，但那是「算」的成本；
 * 契约面要的是「确定的字节」——同一次构建的 42 份 JSON 共享同一个 generatedAt
 * 与 source.commit，消费方可以按文件做 CDN 缓存与完整性校验。动态结论
 * （用户保存的主题）走 /r/check 即时算，不进这个发布面。
 *
 * 未收录的 slug（含 alias 与不存在的 id）：404，不 fallback 到现算——
 * 这个端点的语义是「发布过的验证结论」，不是「现场验证服务」（那是 /r/check）。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { resolveSlug } from "@/utils/preset-lifecycle";

export const runtime = "nodejs";

const CACHE = "public, max-age=300, stale-while-revalidate=86400";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = resolveSlug(id.replace(/\.json$/, ""));
  const path = join(process.cwd(), "public", "r", "verified", `${slug}.json`);
  try {
    const body = readFileSync(path, "utf8");
    return new Response(body, {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": CACHE },
    });
  } catch {
    return new Response(
      JSON.stringify({
        error: "not_found",
        message: `没有 ${slug} 的已发布验证结论。内置预设由构建期生成；自定义主题请用 POST /r/check 即时判定。`,
      }),
      { status: 404, headers: { "content-type": "application/json; charset=utf-8" } }
    );
  }
}
