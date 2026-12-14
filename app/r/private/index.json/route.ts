import { NextResponse } from "next/server";
import { resolvePrivateAccess } from "@/lib/private-access";
import { listUnpublishedThemesForUser } from "@/lib/theme-service";
import { absoluteUrl } from "@/lib/site";
import { themeTokenHasScope } from "@/lib/theme-access-token";
import { legacyJsonError } from "@/lib/error-response";

/**
 * 私有主题索引：只列出令牌所属用户**未发布**的主题。
 * 令牌无效/过期 → 401（此时不存在枚举风险，因为根本没有可用资源）。
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const access = await resolvePrivateAccess(request);

  // R-02：显式要求 read scope。当前所有令牌都带 read，但把语义写出来，
  // 将来新增「只带 ai 的令牌」时这里不会漏。
  if (!access || !themeTokenHasScope(access.scope, "read")) {
    return legacyJsonError("链接无效或已过期", { status: 401 });
  }

  const rows = await listUnpublishedThemesForUser(access.userId);

  // 短时链接把 ?t= 带进每条结果；Bearer 调用不能生成空的 ?t=
  const linkToken = url.searchParams.get("t");

  return NextResponse.json(
    {
      count: rows.length,
      items: rows.map((row) => {
        // 对外链接用配置域名拼，不跟 Host 头：索引是给 agent 复制的，
        // 伪造 Host 不该让链接指向别处。
        const base = absoluteUrl(`/r/private/themes/${row.id}`);
        return {
          id: row.id,
          name: row.name,
          updatedAt: row.updatedAt,
          url: linkToken ? `${base}?t=${encodeURIComponent(linkToken)}` : base,
        };
      }),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
