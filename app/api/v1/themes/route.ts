import { db } from "@/db";
import { theme as themeTable } from "@/db/schema";
import { requireAuth } from "@/lib/oauth";
import { summarizeThemeContrast } from "@/utils/contrast-check";
import { createTheme } from "@/actions/themes";
import type { ThemeStyles } from "@/types/theme";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  const themes = await db
    .select({
      id: themeTable.id,
      name: themeTable.name,
      styles: themeTable.styles,
      createdAt: themeTable.createdAt,
      updatedAt: themeTable.updatedAt,
    })
    .from(themeTable)
    .where(eq(themeTable.userId, auth.tokenData.userId));

  return Response.json({ data: themes });
}

/**
 * POST /api/v1/themes —— 授权 agent 写回主题（作用域 `themes:write`）。
 *
 * 为什么卡对比度：agent 闭环里最危险的一步是「把生成的配色直接塞进用户账号」。
 * 不达标的配色一旦落库，用户以为这就是可用主题，问题会被推到后面每一个页面。
 * 所以这里复用 utils/contrast-check 的唯一实现，**不达标直接 422 并给出逐项明细**，
 * 让 agent 能自己读了再改——而不是留个警告让它继续。
 *
 * 归属、配额、版本快照都走 actions/themes.ts 的 createTheme，不另写一套。
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, "themes:write");
  if (auth.error) return auth.error;

  let body: { name?: unknown; styles?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return Response.json({ error: "name_required" }, { status: 400 });
  if (!body.styles || typeof body.styles !== "object") {
    return Response.json({ error: "styles_required" }, { status: 400 });
  }

  const styles = body.styles as ThemeStyles;
  const contrast = summarizeThemeContrast(styles);
  if (contrast.fails.length > 0) {
    return Response.json(
      {
        error: "contrast_failed",
        message: "对比度不达标，未写入。请调整后重试。",
        details: contrast,
      },
      { status: 422 }
    );
  }

  try {
    const created = await createTheme(
      { name, styles },
      { actingUserId: auth.tokenData.userId }
    );
    if (!created.success) {
      // 配额满了不该报 400（不是请求有问题），也不该静默成功
      const code = created.error?.code;
      const status = code === "THEME_LIMIT_REACHED" ? 402 : 400;
      return Response.json(
        { error: code ?? "create_failed", message: created.error?.message ?? "创建失败" },
        { status }
      );
    }
    const theme = created.data;
    return Response.json(
      {
        data: { id: theme.id, name: theme.name, url: "/editor/theme/" + theme.id },
        contrast,
      },
      { status: 201 }
    );
  } catch (error) {
    const err = error as Error & { name?: string };
    if (err?.name === "ValidationError") {
      return Response.json({ error: "invalid_theme", message: err.message }, { status: 400 });
    }
    throw error;
  }
}
