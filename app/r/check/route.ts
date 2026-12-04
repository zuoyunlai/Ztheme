import { NextResponse } from "next/server";

import {
  RequestBodyInvalidJsonError,
  RequestBodyTooLargeError,
  readJsonWithLimit,
} from "@/lib/read-json-with-limit";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { PRESET_CHECKS } from "@/utils/preset-rules";
import { evaluateThemeContrastDetailed, type ContrastPair } from "@/utils/contrast-check";
import { evaluateThemeAdvisory } from "@/utils/contrast-nontext";
import { evaluateAssertions, type RuleAssertion } from "@/utils/preset-rules";
import { analyzeCjkForProject } from "@/utils/cjk-check";
import { z } from "zod";

// 断言按判别联合校验：未知 kind 不能落进 evaluateAssertions 的默认分支，
// 否则调用方会拿到一个「看着像结果」的错误判定。
const assertionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("radius-tier"),
    token: z.enum(["control", "card", "modal"]),
    expect: z.enum(["sm", "md", "lg", "xl"]),
  }),
  z.object({ kind: z.literal("tracking"), expect: z.enum(["tight", "normal", "wide"]) }),
  z.object({ kind: z.literal("dark-surface"), expect: z.enum(["dark", "neutral"]) }),
  z.object({ kind: z.literal("light-surface"), expect: z.enum(["white-ish", "tinted"]) }),
  z.object({
    kind: z.literal("font-category"),
    token: z.enum(["font-sans", "font-serif"]),
    expect: z.enum(["sans", "serif"]),
  }),
]);

/**
 * POST /r/check —— 全站对比度判定的**唯一入口**。
 *
 * 为什么要有这个接口：判定算法过去散在四处（门禁脚本、服务端 util、编辑器面板、CLI），
 * 各认一部分颜色格式，解析不了就静默跳过并报「全部达标」。CLI 是纯 .mjs、发布在 npm 上，
 * 既不能 import 本仓的 TS，也不该自带第五份算法——所以让它把变量交给这里算。
 *
 * 请求体：
 *   light / dark 两张令牌表，外加 brands 品牌的亮暗子集；三者至少给一个，全空返回 400。
 *
 * 响应体：
 *   { fails: string[], warns: string[], unknown: string[], boundary: number, pairs: ContrastPair[] }
 *   unknown 不是「通过」：解析不了的颜色（color-mix / 半透明 / 缺值）都记在这里，
 *   调用方必须把它们报给用户或 agent，不能当达标。
 */
export const runtime = "nodejs";

const MAX_BODY_BYTES = 256 * 1024;
const MAX_TOKENS_PER_SET = 200;
const MAX_TOKEN_VALUE_CHARS = 400;
const MAX_BRANDS = 20;
const MAX_ASSERTIONS = 200;
const RATE_LIMIT_PER_MINUTE = 300;

type TokenSet = Record<string, unknown>;

function isTokenSet(value: unknown): value is TokenSet {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function tokenSetIssue(value: unknown, label: string): string | null {
  if (!isTokenSet(value)) return label + " 必须是对象";
  const entries = Object.entries(value);
  if (entries.length > MAX_TOKENS_PER_SET) return label + " 令牌数量超过上限";
  for (const [key, raw] of entries) {
    if (typeof raw !== "string") return label + "." + key + " 必须是字符串";
    if (raw.length > MAX_TOKEN_VALUE_CHARS) return label + "." + key + " 过长";
  }
  return null;
}

export async function POST(req: Request) {
  // R-05：取不到**可信** IP 时跳过 IP 维度限流。
  //
  // 为什么不是「退化成共享桶」：共享桶意味着一个来源的滥用会把
  // **所有**正常用户一起限掉——误伤代价远大于滥用代价。这个端点是
  // 纯静态计算（不调模型、不写库、没有外部成本），滥用它最多是浪费 CPU，
  // 所以宁可不限流也不误伤。
  //
  // 部署方配了 TRUSTED_PROXY_HOPS 时，这条限流照常生效。
  const ip = clientIp(req.headers);
  if (ip) {
    const limited = await rateLimit(`rcheck:${ip}`, {
      limit: RATE_LIMIT_PER_MINUTE,
      windowSeconds: 60,
    });
    if (!limited.success) {
      return NextResponse.json(
        { error: "rate_limited" },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))),
          },
        }
      );
    }
  }

  let body: unknown;
  try {
    body = await readJsonWithLimit(req, MAX_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "body_too_large" }, { status: 413 });
    }
    if (error instanceof RequestBodyInvalidJsonError) {
      return NextResponse.json({ error: "invalid_json" }, { status: 400 });
    }
    throw error;
  }

  const input = (body ?? {}) as { light?: unknown; dark?: unknown; brands?: unknown };

  const light = isTokenSet(input.light) ? input.light : undefined;
  const dark = isTokenSet(input.dark) ? input.dark : undefined;
  const brands: Record<string, { light?: TokenSet; dark?: TokenSet }> = {};
  if (isTokenSet(input.brands)) {
    const brandEntries = Object.entries(input.brands);
    if (brandEntries.length > MAX_BRANDS) {
      return NextResponse.json({ error: "too_many_brands" }, { status: 400 });
    }
    for (const [id, sets] of brandEntries) {
      if (!isTokenSet(sets)) continue;
      brands[id] = {
        light: isTokenSet(sets.light) ? sets.light : undefined,
        dark: isTokenSet(sets.dark) ? sets.dark : undefined,
      };
    }
  }

  const tokenSets: [string, TokenSet | undefined][] = [
    ["light", light],
    ["dark", dark],
    ...Object.entries(brands).flatMap(([id, sets]): [string, TokenSet | undefined][] => [
      [`brand:${id}.light`, sets.light],
      [`brand:${id}.dark`, sets.dark],
    ]),
  ];

  for (const [label, value] of tokenSets) {
    if (value === undefined) continue;
    const issue = tokenSetIssue(value, label);
    if (issue) {
      return NextResponse.json({ error: "invalid_tokens", message: issue }, { status: 400 });
    }
  }

  const hasAny =
    (light && Object.keys(light).length > 0) ||
    (dark && Object.keys(dark).length > 0) ||
    Object.values(brands).some(
      (sets) => Object.keys(sets.light ?? {}).length > 0 || Object.keys(sets.dark ?? {}).length > 0
    );
  if (!hasAny) {
    return NextResponse.json(
      { error: "empty", hint: "至少给 light / dark / brands 之一，且要有键" },
      { status: 400 }
    );
  }

  const detailed = evaluateThemeContrastDetailed(
    { light, dark, brands },
    PRESET_CHECKS.pairs as ContrastPair[],
    PRESET_CHECKS.boundary
  );
  const report = detailed.report;
  // 非文本 1.4.11（或逻辑）：只进 advisory，不进 verified；老调用方可忽略
  const advisory = evaluateThemeAdvisory({ light, dark, brands });

  // 可选：把规则断言一并发来，这里逐条判（断言仍然只有一份实现，
  // 在 utils/preset-rules.ts 的 evaluateAssertions）
  const rawAssertions = (body as { assertions?: unknown }).assertions;
  if (Array.isArray(rawAssertions) && rawAssertions.length > MAX_ASSERTIONS) {
    return NextResponse.json({ error: "too_many_assertions" }, { status: 400 });
  }
  let assertions: RuleAssertion[] | undefined;
  if (rawAssertions !== undefined && rawAssertions !== null) {
    const parsed = z.array(assertionSchema).safeParse(rawAssertions);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "invalid_assertions", message: parsed.error.issues[0]?.message },
        { status: 400 }
      );
    }
    assertions = parsed.data;
  }
  const assertionResults = assertions?.length
    ? evaluateAssertions(assertions, { light, dark })
    : undefined;

  return NextResponse.json(
    {
      ...report,
      // 分档明细与非文本 advisory：只增不改，老调用方可以忽略
      byTier: detailed.byTier,
      advisory,
      // 项目侧 CJK：只判声明了的字体令牌；declared=false 时调用方应跳过而不是判失败
      cjk: analyzeCjkForProject({ light, dark }),
      boundary: PRESET_CHECKS.boundary,
      pairs: PRESET_CHECKS.pairs,
      ...(assertionResults ? { assertionResults } : {}),
    },
    { headers: { "cache-control": "no-store" } }
  );
}
