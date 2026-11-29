import { NextResponse } from "next/server";

import { rateLimit } from "@/lib/rate-limit";
import { PRESET_CHECKS } from "@/utils/preset-rules";
import { evaluateThemeContrast, type ContrastPair } from "@/utils/contrast-check";
import { evaluateAssertions, type RuleAssertion } from "@/utils/preset-rules";
import { analyzeCjkForProject } from "@/utils/cjk-check";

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
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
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

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "body_too_large" }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  // chunked 请求可能没有 content-length，解析后按实际字节兜底
  if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "body_too_large" }, { status: 413 });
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
    ...Object.entries(brands).flatMap(
      ([id, sets]): [string, TokenSet | undefined][] => [
        [`brand:${id}.light`, sets.light],
        [`brand:${id}.dark`, sets.dark],
      ]
    ),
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
    Object.keys(brands).length > 0;
  if (!hasAny) {
    return NextResponse.json(
      { error: "empty", hint: "至少给 light / dark / brands 之一，且要有键" },
      { status: 400 }
    );
  }

  const report = evaluateThemeContrast(
    { light, dark, brands },
    PRESET_CHECKS.pairs as ContrastPair[],
    PRESET_CHECKS.boundary
  );

  // 可选：把规则断言一并发来，这里逐条判（断言仍然只有一份实现，
  // 在 utils/preset-rules.ts 的 evaluateAssertions）
  const rawAssertions = (body as { assertions?: unknown }).assertions;
  if (Array.isArray(rawAssertions) && rawAssertions.length > MAX_ASSERTIONS) {
    return NextResponse.json({ error: "too_many_assertions" }, { status: 400 });
  }
  const assertions = Array.isArray(rawAssertions)
    ? (rawAssertions.filter(
        (a) => !!a && typeof a === "object" && typeof (a as { kind?: unknown }).kind === "string"
      ) as RuleAssertion[])
    : undefined;
  const assertionResults = assertions?.length
    ? evaluateAssertions(assertions, { light, dark })
    : undefined;

  return NextResponse.json(
    {
      ...report,
      // 项目侧 CJK：只判声明了的字体令牌；declared=false 时调用方应跳过而不是判失败
      cjk: analyzeCjkForProject({ light, dark }),
      boundary: PRESET_CHECKS.boundary,
      pairs: PRESET_CHECKS.pairs,
      ...(assertionResults ? { assertionResults } : {}),
    },
    { headers: { "cache-control": "no-store" } }
  );
}
