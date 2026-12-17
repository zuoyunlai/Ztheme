import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { summarizeThemeContrast, type ThemeContrastSummary } from "@/utils/contrast-check";
import type { ThemeStyles } from "@/types/theme";

/**
 * v1 主题写入面的共用闸门。
 *
 * POST /api/v1/themes 与 PATCH /api/v1/themes/<id> 是给 agent 用的写入接口：
 * 请求体上限、body 解析错误映射、对比度闸门这三处此前各写一遍，
 * 改一处就会变成「POST 拦了、PATCH 没拦」的口径分叉。
 *
 * 响应体沿用 v1 已发布的契约（裸 `{ error }` 形态），与站内 lib/error-response
 * 的 `{code,message,data,status}` 不同——对外契约不动，只把判定收敛到一处。
 */

/** 两个写入口共用的请求体上限。 */
export const THEME_WRITE_MAX_BODY_BYTES = 64 * 1024;

/** 请求体原样（字段还没归一化）。 */
export type ThemeWriteBody = { name?: unknown; styles?: unknown };

export type ThemeWriteBodyResult =
  | { ok: true; body: ThemeWriteBody }
  | { ok: false; response: Response };

export type ThemeContrastGateResult =
  | { ok: true; contrast: ThemeContrastSummary }
  | { ok: false; response: Response };

/**
 * 读写入请求体：超限 / 非法 JSON 直接映射成 v1 契约的响应。
 *
 * 与 /r/check 用同一个 readJsonWithLimit，但错误码按 v1 契约给
 * （body_too_large / invalid_json）。
 */
export async function readThemeWriteBody(req: Request): Promise<ThemeWriteBodyResult> {
  try {
    const parsed = await readJsonWithLimit(req, THEME_WRITE_MAX_BODY_BYTES);
    // body 可能是 null / 数组 / 标量：统一当成空对象，
    // 否则下面的字段读取会抛 TypeError（500），而不是给出「缺字段」的 400。
    const body =
      parsed && typeof parsed === "object" ? (parsed as ThemeWriteBody) : ({} as ThemeWriteBody);
    return { ok: true, body };
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return {
        ok: false,
        response: Response.json({ error: "body_too_large" }, { status: 413 }),
      };
    }
    if (error instanceof RequestBodyInvalidJsonError) {
      return {
        ok: false,
        response: Response.json({ error: "invalid_json" }, { status: 400 }),
      };
    }
    throw error;
  }
}

/**
 * 归一化写入字段。
 *
 * name 保留「空串」与「缺失」的区别：PATCH 只改名时传空串会走到值域校验
 * （invalid_theme），改成 undefined 就会被当成「没改名」静默放行。
 */
export function readThemeWriteFields(body: ThemeWriteBody): {
  name?: string;
  styles?: ThemeStyles;
} {
  const name = typeof body.name === "string" ? body.name.trim() : undefined;
  const styles =
    body.styles && typeof body.styles === "object" ? (body.styles as ThemeStyles) : undefined;
  return { name, styles };
}

/**
 * 对比度闸门：不达标 / 无法判定 / 零配对一律拒写。
 *
 * unknown（color-mix / 半透明 / 半声明）不算通过——CLI --strict 与 /r/check
 * 同口径，v1 写入不能比它们更松。
 */
export function checkThemeContrastGate(styles: ThemeStyles): ThemeContrastGateResult {
  const contrast = summarizeThemeContrast(styles);
  const judged = contrast.judged.light + contrast.judged.dark;
  if (contrast.fails.length > 0 || contrast.unknown.length > 0 || judged === 0) {
    return {
      ok: false,
      response: Response.json(
        {
          error: "contrast_failed",
          message: "对比度不达标或无法判定，未写入。请调整后重试。",
          details: contrast,
        },
        { status: 422 }
      ),
    };
  }
  return { ok: true, contrast };
}
