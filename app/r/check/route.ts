import { NextResponse } from "next/server";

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

type TokenSet = Record<string, unknown>;

function isTokenSet(value: unknown): value is TokenSet {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const input = (body ?? {}) as { light?: unknown; dark?: unknown; brands?: unknown };

  const light = isTokenSet(input.light) ? input.light : undefined;
  const dark = isTokenSet(input.dark) ? input.dark : undefined;
  const brands: Record<string, { light?: TokenSet; dark?: TokenSet }> = {};
  if (isTokenSet(input.brands)) {
    for (const [id, sets] of Object.entries(input.brands)) {
      if (!isTokenSet(sets)) continue;
      brands[id] = {
        light: isTokenSet(sets.light) ? sets.light : undefined,
        dark: isTokenSet(sets.dark) ? sets.dark : undefined,
      };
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
