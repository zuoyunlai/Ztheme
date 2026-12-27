import { NextResponse } from "next/server";
import { z } from "zod";

import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { NO_STORE_HEADERS } from "@/lib/http-cache";
import { jsonError } from "@/lib/error-response";
import { evaluateRenderFacts, type RenderFact, type RenderProfile } from "@/utils/render-check";

/**
 * POST /r/render-check —— 渲染层判定的唯一服务端入口（M1，方案 §5.3.6 / Q1 拍板）。
 *
 * 本地 runner（ztheme-render）只负责用 Playwright 在真实浏览器里采集事实
 * （颜色、字号、字重、背景合成结果、字体加载状态、溢出测量、文本样本），
 * 判定在这里用与 /r/check 同源的颜色数学（utils/contrast-check → color-core）完成。
 * CLI/runner 不复制公式。
 *
 * 安全面：入库前用 zod 逐字段校验 + 上限；只接收事实，不接收源码/HTML；
 * 不在此落库、不触发 AI、不读数据库；响应不缓存（NO_STORE_HEADERS）。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_FACTS = 5000;
const RATE_LIMIT_PER_MINUTE = 120;

const locatorSchema = z.object({
  selector: z.string().min(1).max(500),
  textSample: z.string().max(500),
  bbox: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
      width: z.number().finite().min(0),
      height: z.number().finite().min(0),
    })
    .optional(),
});

const overflowSchema = z.object({
  horizontal: z.boolean(),
  clipped: z.boolean(),
  scrollWidth: z.number().finite().optional(),
  clientWidth: z.number().finite().optional(),
  tolerancePx: z.number().finite().min(0).max(100).optional(),
});

const factSchema = z.object({
  id: z.string().max(120).optional(),
  routeId: z.string().min(1).max(120),
  path: z.string().min(1).max(500),
  state: z.string().max(120).optional(),
  viewport: z.string().min(1).max(120),
  colorScheme: z.enum(["light", "dark"]),
  locator: locatorSchema,
  fontSizePx: z.number().finite().min(0).max(2000),
  fontWeight: z.number().finite().min(1).max(1000),
  foreground: z.string().max(120),
  background: z.string().max(120).nullable(),
  backgroundIssue: z.string().max(200).optional(),
  cjk: z.boolean().optional(),
  fontFamily: z.string().max(500).optional(),
  fontLoaded: z.boolean().optional(),
  cjkFallback: z.boolean().optional(),
  overflow: overflowSchema.optional(),
  screenshot: z.string().max(1000).optional(),
  evidence: z.record(z.string(), z.unknown()).optional(),
});

const bodySchema = z.object({
  schema: z.string().max(80).optional(),
  profile: z.enum(["theme", "cjk"]),
  facts: z.array(factSchema).max(MAX_FACTS),
  colorSchemesRan: z.array(z.string().max(20)).max(10).optional(),
  thresholds: z
    .object({
      textContrast: z.number().finite().min(1).max(21).optional(),
      largeTextContrast: z.number().finite().min(1).max(21).optional(),
    })
    .optional(),
});

export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  const limited = await rateLimit(ip ? `rendercheck:${ip}` : "rendercheck:global", {
    limit: ip ? RATE_LIMIT_PER_MINUTE : RATE_LIMIT_PER_MINUTE * 4,
    windowSeconds: 60,
  });
  if (!limited.success) {
    const response = jsonError("RATE_LIMITED", "rate_limited", undefined, 429);
    response.headers.set(
      "Retry-After",
      String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000)))
    );
    return response;
  }

  let body: unknown;
  try {
    body = await readJsonWithLimit(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return jsonError("PAYLOAD_TOO_LARGE", "body_too_large", undefined, 413);
    }
    if (error instanceof RequestBodyInvalidJsonError) {
      return jsonError("VALIDATION_ERROR", "invalid_json", undefined, 400);
    }
    throw error;
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "请求体不合法",
      { error: "invalid_render_facts" },
      400
    );
  }

  const input = parsed.data;
  const evaluation = evaluateRenderFacts({
    profile: input.profile as RenderProfile,
    facts: input.facts as RenderFact[],
    colorSchemesRan: input.colorSchemesRan,
    thresholds: input.thresholds,
  });

  return NextResponse.json(
    {
      schema: "ztheme.render-check/1",
      engine: {
        contract: "ztheme.render-contract/1",
        ruleset: evaluation.ruleset,
        thresholds: evaluation.thresholds,
      },
      profile: evaluation.profile,
      ok: evaluation.ok,
      summary: evaluation.summary,
      findings: evaluation.findings,
      ...(evaluation.modeCoverage ? { modeCoverage: evaluation.modeCoverage } : {}),
    },
    { headers: NO_STORE_HEADERS }
  );
}
