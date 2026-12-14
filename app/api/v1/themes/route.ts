import { requireAuth } from "@/lib/oauth";
import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { createThemeForUser, listThemesForUser } from "@/lib/theme-service";
import { isValidationError } from "@/lib/error-identity";
import { jsonError } from "@/lib/error-response";
import { rateLimitResponse } from "@/lib/rate-limit";
import { summarizeThemeContrast } from "@/utils/contrast-check";
import { mergeThemeStylesWithDefaults, type PartialThemeStyles } from "@/utils/theme-styles";
import { themeStylesSchema, type ThemeStyles } from "@/types/theme";
import { NextRequest } from "next/server";

const MAX_BODY_BYTES = 64 * 1024;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, "themes:read");
  if (auth.error) return auth.error;

  // 认证后的读接口也要限流：泄露的 token 不能无限翻页扫库。
  const limited = await rateLimitResponse(
    `v1:themes:read:${auth.tokenData.userId}`,
    { limit: 120, windowSeconds: 60 }
  );
  if (limited) return limited;

  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const offset = Number(url.searchParams.get("offset") ?? 0);

  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return Response.json(
      { error: "invalid_limit", message: `limit must be 1..${MAX_LIMIT}` },
      { status: 400 }
    );
  }
  if (!Number.isInteger(offset) || offset < 0) {
    return Response.json(
      { error: "invalid_offset", message: "offset must be >= 0" },
      { status: 400 }
    );
  }

  const { rows: themes, total } = await listThemesForUser(
    auth.tokenData.userId,
    limit,
    offset
  );

  return Response.json({
    data: themes,
    pagination: { limit, offset, total },
  });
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

  // 写入 + 版本快照 + 对比度计算都是重操作：每用户每分钟 30 次。
  const limited = await rateLimitResponse(
    `v1:themes:write:${auth.tokenData.userId}`,
    { limit: 30, windowSeconds: 60 }
  );
  if (limited) return limited;

  let body: { name?: unknown; styles?: unknown };
  try {
    body = (await readJsonWithLimit(req, MAX_BODY_BYTES)) as { name?: unknown; styles?: unknown };
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return Response.json({ error: "body_too_large" }, { status: 413 });
    }
    if (error instanceof RequestBodyInvalidJsonError) {
      return Response.json({ error: "invalid_json" }, { status: 400 });
    }
    throw error;
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return Response.json({ error: "name_required" }, { status: 400 });
  if (!body.styles || typeof body.styles !== "object") {
    return Response.json({ error: "styles_required" }, { status: 400 });
  }

  const merged = mergeThemeStylesWithDefaults(body.styles as PartialThemeStyles);
  const parsed = themeStylesSchema.safeParse(merged);
  if (!parsed.success) {
    return jsonError("VALIDATION_ERROR", "invalid_styles", parsed.error.flatten(), 400);
  }
  const styles: ThemeStyles = parsed.data;
  const contrast = summarizeThemeContrast(styles);
  // unknown（color-mix / 半透明 / 半声明）和「零配对」都不是通过。
  // CLI --strict 与 /r/check 同口径；v1 写入不能比它们更松。
  const judged = contrast.judged.light + contrast.judged.dark;
  if (contrast.fails.length > 0 || contrast.unknown.length > 0 || judged === 0) {
    return Response.json(
      {
        error: "contrast_failed",
        message: "对比度不达标或无法判定，未写入。请调整后重试。",
        details: contrast,
      },
      { status: 422 }
    );
  }

  try {
    const created = await createThemeForUser(auth.tokenData.userId, { name, styles });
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
    if (isValidationError(error)) {
      return Response.json({ error: "invalid_theme", message: error.message }, { status: 400 });
    }
    throw error;
  }
}
