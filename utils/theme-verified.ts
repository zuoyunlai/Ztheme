import { analyzeCjk } from "@/utils/cjk-check";
import {
  summarizeThemeContrast,
  type StylesLike,
  type ThemeContrastSummary,
} from "@/utils/contrast-check";
import {
  assertionsFor,
  evaluateAssertions,
  getPresetRules,
  type RuleAssertionResult,
} from "@/utils/preset-rules";

/**
 * 「verified」= 对比度通过 + 规则断言通过 + CJK 就绪。
 *
 * 三条都复用已有判定：对比度走 summarizeThemeContrast（与站点门禁、CLI 同一份），
 * 规则走 assertionsFor / evaluateAssertions，CJK 走 analyzeCjk。这里只做合成，
 * 不重新定义任何阈值。
 *
 * 刻意把「解析不了」算作未通过：verified 是「我们验证过」，不是「没发现明显问题」。
 * 一条 color-mix() 让对比度算不出来时，给徽章等于把假绿盖了章。
 */
export type VerificationReport = {
  ok: boolean;
  contrast: { ok: boolean; fails: string[]; unknown: string[] };
  rules: { ok: boolean; failed: string[]; basis: "curated" | "derived" };
  cjk: ReturnType<typeof analyzeCjk>;
};

/** 接收已算出的三条检查腿；审计页可直接复用明细，不必再跑一次检查。 */
export function composeVerification({
  contrast,
  results,
  cjk,
  basis,
}: {
  contrast: ThemeContrastSummary;
  results: RuleAssertionResult[];
  cjk: VerificationReport["cjk"];
  basis: VerificationReport["rules"]["basis"];
}): VerificationReport {
  // 零配对兜底：一档什么配对都没声明时，「没有失败」不等于「验过」。
  // 只在主题层做；项目侧 /r/check 允许只给 light，不受此约束。
  const unknown = [...contrast.unknown];
  if (contrast.judged.light === 0) unknown.push("light 没有任何可判定的配对");
  if (contrast.judged.dark === 0) unknown.push("dark 没有任何可判定的配对");

  const contrastOk = contrast.fails.length === 0 && unknown.length === 0;
  const rulesOk = results.every((result) => result.ok);

  return {
    ok: contrastOk && rulesOk && cjk.ok,
    contrast: { ok: contrastOk, fails: contrast.fails, unknown },
    rules: {
      ok: rulesOk,
      failed: results.filter((result) => !result.ok).map((result) => result.about),
      // 目前 3 套有人工断言（modern-minimal / bold-tech / vintage-paper），其余 39 套为派生：
      // 期望值与实测值同源，只能证明「主题与自己的令牌自洽」，不是独立质量门。徽章文案必须如实标注。
      basis,
    },
    cjk,
  };
}

export function verifyTheme(slug: string, label: string, styles: StylesLike): VerificationReport {
  const { rules } = getPresetRules(slug, label, styles);
  const assertions = rules.assertions ?? assertionsFor(rules, styles);
  const results = evaluateAssertions(assertions, styles);

  return composeVerification({
    contrast: summarizeThemeContrast(styles),
    results,
    cjk: analyzeCjk(styles),
    basis: rules.assertions?.length ? "curated" : "derived",
  });
}
