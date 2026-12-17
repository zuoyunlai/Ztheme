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
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

import { publicCacheControl } from "@/lib/http-cache";
import { normalizeThemeId } from "@/lib/theme-path";

export const runtime = "nodejs";

const CACHE = publicCacheControl(300, { staleWhileRevalidateSeconds: 86400 });

/** 与预设 slug 同一约束；不允许路径分隔符、点段或空段。 */
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

/**
 * 把路由参数解析成发布目录内的绝对路径。
 *
 * 路由参数来自 URL，且 Next 会把 `%2F` 解码进参数：`..%2F..%2Fpackage`
 * 会变成 `../../package`。这里必须先做 slug 白名单，再做 resolve 后的
 * 目录包含校验，不能把原始参数直接交给 join。
 */
export function resolveVerifiedFile(id: string, root = process.cwd()): string | null {
  const slug = normalizeThemeId(id);
  if (!SLUG_RE.test(slug)) return null;

  const dir = resolve(root, "public", "r", "verified");
  const file = resolve(dir, `${slug}.json`);
  return file.startsWith(dir + sep) ? file : null;
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const slug = normalizeThemeId(id);
  const file = resolveVerifiedFile(id);

  if (file) {
    try {
      // 路径由白名单 slug 拼成，但 Turbopack 只能看到「动态路径」并把整仓
      // trace 进产物。这里显式关闭自动 tracing：public/ 由部署整体复制，
      // 运行时文件一定存在；安全边界仍由 resolveVerifiedFile 保证。
      const body = await readFile(/* turbopackIgnore: true */ file, "utf8");
      return new Response(body, {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": CACHE },
      });
    } catch {
      // 文件不存在或不可读：落到统一 404，不区分原因。
    }
  }

  return new Response(
    JSON.stringify({
      error: "not_found",
      message: `没有 ${slug} 的已发布验证结论。内置预设由构建期生成；自定义主题请用 POST /r/check 即时判定。`,
    }),
    { status: 404, headers: { "content-type": "application/json; charset=utf-8" } }
  );
}
