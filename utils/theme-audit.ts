import { analyzeCjk } from "./cjk-check";
import { applyDeviations } from "./a11y-deviations";
import type { ApcaFinding } from "./contrast-apca";
import { summarizeThemeContrastApca } from "./contrast-apca-config";
import {
  evaluateThemeContrastDetailed,
  judgedFromContrastItems,
  type ContrastItem,
  type ContrastPair,
  type StylesLike,
} from "./contrast-check";
import { lifecycleOf, type PresetLifecycle } from "./preset-lifecycle";
import { ruleConstraints, type RuleConstraint } from "./preset-constraints";
import {
  PRESET_CHECKS,
  assertionsFor,
  evaluateAssertions,
  getPresetRules,
  type RuleAssertionResult,
} from "./preset-rules";
import { composeVerification, type VerificationReport } from "./theme-verified";

/**
 * 公开审计页的数据组装层。
 *
 * 只做三件事：取数、排序、给出徽章状态。判定一律来自已有实现：
 * - 对比度 → evaluateThemeContrastDetailed（与 summarizeThemeContrast 同一次遍历）
 * - 三项结论 → composeVerification（与 verifyTheme 共用同一份合成）
 * - APCA → summarizeThemeContrastApca（补充检查，不参与 verified）
 * 这里不出现任何阈值字面量，全部从 PRESET_CHECKS 读。
 */

export type AuditBadgeState = "verified" | "unverified" | "failing";

export type AuditReport = {
  slug: string;
  label: string;
  origin: string;
  source: "curated" | "derived";
  /** 等于 verifyTheme(...).ok，不得另行推导 */
  verified: boolean;
  badgeState: AuditBadgeState;
  contrast: {
    ok: boolean;
    fails: string[];
    warns: string[];
    unknown: string[];
    /** 被台账有效豁免的失败 */
    accepted: string[];
    /** 命中台账但已过期的失败 */
    expired: string[];
    items: ContrastItem[];
  };
  apca: { advisory: true; findings: ApcaFinding[] };
  rules: {
    ok: boolean;
    basis: "curated" | "derived";
    results: RuleAssertionResult[];
    constraints: RuleConstraint[];
  };
  cjk: VerificationReport["cjk"];
  inputs: {
    boundary: number;
    pairCount: number;
    lifecycle: PresetLifecycle & { status: "active" | "deprecated" };
    computedAt: string;
  };
};

/**
 * 三态徽章：
 * - verified：三项都过
 * - failing：存在已知失败（对比度 / 规则断言 / CJK），哪怕同时有判不了的配对
 * - unverified：没有已知失败，但存在「判不了」的配对，不能算通过
 */
export function badgeStateOf(verified: boolean, unknownCount: number, failureCount = 0): AuditBadgeState {
  if (verified) return "verified";
  if (failureCount > 0) return "failing";
  return unknownCount > 0 ? "unverified" : "failing";
}

/** 已知失败数：对比度 + 规则断言 + CJK。有已知失败时不能被 unknown 降级成「未验证」。 */
export function failureCountOf(verification: VerificationReport): number {
  return (
    verification.contrast.fails.length +
    verification.rules.failed.length +
    (verification.cjk.ok ? 0 : 1)
  );
}

/** 稳定排序：light → dark → 品牌按 id 字典序（light 在 dark 前）→ 配对按契约顺序。 */
function sortItems(items: ContrastItem[], pairs: ContrastPair[]): ContrastItem[] {
  const pairIndex = new Map(pairs.map(([fg, bg], index) => [`${fg}/${bg}`, index]));

  const rankOf = (scope: string): [number, string, number] => {
    if (scope === "light") return [0, "", 0];
    if (scope === "dark") return [1, "", 0];
    const brand = /^brand:(.+) (light|dark)$/.exec(scope);
    const brandId = brand?.[1];
    const brandMode = brand?.[2];
    if (brandId && (brandMode === "light" || brandMode === "dark")) {
      return [2, brandId, brandMode === "light" ? 0 : 1];
    }
    return [3, scope, 0];
  };

  return [...items].sort((a, b) => {
    const ra = rankOf(a.scope);
    const rb = rankOf(b.scope);
    if (ra[0] !== rb[0]) return ra[0] - rb[0];
    if (ra[1] !== rb[1]) return ra[1] < rb[1] ? -1 : 1;
    if (ra[2] !== rb[2]) return ra[2] - rb[2];
    return (pairIndex.get(`${a.fg}/${a.bg}`) ?? 0) - (pairIndex.get(`${b.fg}/${b.bg}`) ?? 0);
  });
}

export function assembleAudit(input: {
  slug: string;
  label?: string;
  origin: string;
  source: "curated" | "derived";
  styles: StylesLike;
}): AuditReport {
  const { slug, origin, source, styles } = input;
  const label = input.label ?? slug;

  const { rules } = getPresetRules(slug, label, styles);
  const assertions = rules.assertions ?? assertionsFor(rules, styles);
  const results = evaluateAssertions(assertions, styles);
  const constraints = ruleConstraints(rules, styles);

  const pairs = PRESET_CHECKS.pairs as ContrastPair[];
  const detailed = evaluateThemeContrastDetailed(styles, pairs, PRESET_CHECKS.boundary);
  const deviations = applyDeviations(slug, detailed.items);
  const verification = composeVerification({
    contrast: {
      ...detailed.report,
      fails: deviations.effectiveFails,
      judged: judgedFromContrastItems(detailed.items),
    },
    results,
    cjk: analyzeCjk(styles),
    basis: rules.assertions?.length ? "curated" : "derived",
    deviations,
  });
  const apca = summarizeThemeContrastApca(styles ?? undefined);

  return {
    slug,
    label,
    origin,
    source,
    verified: verification.ok,
    badgeState: badgeStateOf(
      verification.ok,
      verification.contrast.unknown.length,
      failureCountOf(verification)
    ),
    contrast: {
      ok: verification.contrast.ok,
      fails: detailed.report.fails,
      warns: detailed.report.warns,
      unknown: detailed.report.unknown,
      accepted: deviations.accepted,
      expired: deviations.expired,
      items: sortItems(detailed.items, pairs).map((item) => ({
        ...item,
        deviation: deviations.badges.get(item),
      })),
    },
    apca: { advisory: true, findings: apca },
    rules: {
      ok: verification.rules.ok,
      basis: verification.rules.basis,
      results,
      constraints,
    },
    cjk: verification.cjk,
    inputs: {
      boundary: PRESET_CHECKS.boundary,
      pairCount: pairs.length,
      lifecycle: lifecycleOf(slug),
      computedAt: new Date().toISOString(),
    },
  };
}
