/**
 * 渲染事实判定（M1，2026-12-27）—— 渲染层唯一判定实现。
 *
 * 边界（方案 §4.2 D1 / §5.3.6、Q1 拍板）：
 * - 本周期只做纯服务端判定；本地 runner（ztheme-render）只采集「事实」并 POST 到
 *   `POST /r/render-check`，不复制对比度/阈值公式。
 * - 本文件只消费事实（颜色、字号、字重、字体加载状态、溢出测量、CJK 文本样本），
 *   不读 DOM、不联网、不依赖 Next.js。
 * - 三态 + 失败关闭：无法判定背景（渐变/图片/滤镜）、无法解析颜色、缺测量数据 →
 *   `unknown`，绝不当成 `pass`。`ok`：有 fail → false；否则有 unknown → null；否则 true。
 * - 字形覆盖 v1 不做阻塞门（Q3）：由 runner 在报告 `coverage.glyphs` 里如实写
 *   "unchecked"；本判定不含字形覆盖规则。
 */
import { createHash } from "node:crypto";
import { contrastRatio } from "./contrast-check";

export type RenderProfile = "theme" | "cjk";
export type RenderStatus = "pass" | "fail" | "unknown";
export type RenderColorScheme = "light" | "dark" | "both";
export type RenderSeverity = "error";

export type RenderOverflowFact = {
  horizontal: boolean;
  clipped: boolean;
  scrollWidth?: number;
  clientWidth?: number;
  tolerancePx?: number;
};

export type RenderLocator = {
  selector: string;
  textSample: string;
  bbox?: { x: number; y: number; width: number; height: number };
};

export type RenderFact = {
  id?: string;
  routeId: string;
  path: string;
  state?: string;
  viewport: string;
  colorScheme: "light" | "dark";
  locator: RenderLocator;
  fontSizePx: number;
  fontWeight: number;
  /** runner 完成前景/背景合成后的不透明 sRGB 值；不可判定时可为空串 */
  foreground: string;
  /** runner 完成背景合成后的不透明 sRGB 值；无法合成时为 null */
  background: string | null;
  /** 无法合成背景的原因码（gradient / image / filter / blend / …） */
  backgroundIssue?: string;
  /** 文本是否含 CJK；缺省由 textSample 判断（避免 runner 与判定口径不一致） */
  cjk?: boolean;
  fontFamily?: string;
  /** document.fonts.ready 后所用字体是否加载成功（未测则不传 → unknown） */
  fontLoaded?: boolean;
  /** 声明/运行时字体栈是否成立中文回退（未测则不传 → unknown） */
  cjkFallback?: boolean;
  overflow?: RenderOverflowFact;
  screenshot?: string;
  evidence?: Record<string, unknown>;
};

export type RenderFactsInput = {
  profile: RenderProfile;
  facts: RenderFact[];
  /** 实际跑过的配色模式（cjk profile 要求 light + dark，否则 CJK-R4 unknown） */
  colorSchemesRan?: string[];
  thresholds?: {
    textContrast?: number;
    largeTextContrast?: number;
  };
};

export type RenderThresholds = {
  textContrast: number;
  largeTextContrast: number;
};

export type RenderFinding = {
  ruleId: string;
  severity: RenderSeverity;
  status: RenderStatus;
  routeId: string;
  path: string;
  state: string;
  viewport: string;
  colorScheme: RenderColorScheme;
  locator: RenderLocator | null;
  measured?: Record<string, unknown>;
  threshold?: Record<string, unknown>;
  reason?: string;
  signature: string;
};

export type RenderEvaluation = {
  profile: RenderProfile;
  ruleset: string;
  thresholds: RenderThresholds;
  ok: boolean | null;
  summary: { pass: number; fail: number; unknown: number; total: number };
  findings: RenderFinding[];
  modeCoverage?: { required: string[]; ran: string[]; missing: string[] };
};

export const DEFAULT_RENDER_THRESHOLDS: RenderThresholds = {
  textContrast: 4.5,
  largeTextContrast: 3.0,
};

const CJK_TEXT_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]|[\u{20000}-\u{2fa1f}]/u;

export function containsCjk(text: string): boolean {
  return CJK_TEXT_RE.test(text);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** WCAG large text：≥24px，或 ≥18.66px 且 bold（≥700）。与方案 §5.2.2 / 附录 C 一致。 */
export function isLargeText(fontSizePx: number, fontWeight: number): boolean {
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && fontWeight >= 700);
}

function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 160);
}

export function signatureOf(parts: {
  ruleId: string;
  routeId: string;
  path: string;
  state: string;
  viewport: string;
  colorScheme: string;
  selector: string;
  textSample: string;
  min?: number;
}): string {
  const payload = JSON.stringify([
    parts.ruleId,
    parts.routeId,
    parts.path,
    parts.state,
    parts.viewport,
    parts.colorScheme,
    parts.selector,
    normalizeText(parts.textSample),
    parts.min ?? null,
  ]);
  return "sha256:" + createHash("sha256").update(payload).digest("hex");
}

function baseFinding(
  fact: RenderFact,
  ruleId: string,
  min?: number
): Pick<
  RenderFinding,
  | "ruleId"
  | "severity"
  | "routeId"
  | "path"
  | "state"
  | "viewport"
  | "colorScheme"
  | "locator"
  | "signature"
> {
  return {
    ruleId,
    severity: "error",
    routeId: fact.routeId,
    path: fact.path,
    state: fact.state ?? "default",
    viewport: fact.viewport,
    colorScheme: fact.colorScheme,
    locator: fact.locator,
    signature: signatureOf({
      ruleId,
      routeId: fact.routeId,
      path: fact.path,
      state: fact.state ?? "default",
      viewport: fact.viewport,
      colorScheme: fact.colorScheme,
      selector: fact.locator.selector,
      textSample: fact.locator.textSample,
      min,
    }),
  };
}

function contrastRuleId(profile: RenderProfile): string {
  return profile === "cjk" ? "CJK-R2.contrast.cjk" : "RR-1.contrast.composited";
}

function overflowRuleId(profile: RenderProfile): string {
  return profile === "cjk" ? "CJK-R3.overflow.clip" : "RR-2.cjk.overflow";
}

function fontRuleId(profile: RenderProfile): string {
  return profile === "cjk" ? "CJK-R1.font.resolved" : "RR-3.font.fallback";
}

function evaluateContrast(
  fact: RenderFact,
  profile: RenderProfile,
  thresholds: RenderThresholds
): RenderFinding {
  const ruleId = contrastRuleId(profile);
  const large = isLargeText(fact.fontSizePx, fact.fontWeight);
  const min = large ? thresholds.largeTextContrast : thresholds.textContrast;
  const base = baseFinding(fact, ruleId, min);
  const threshold = { type: "wcag-text", min, large };

  if (fact.background === null || fact.background === "") {
    return {
      ...base,
      status: "unknown",
      reason: fact.backgroundIssue || "background-unresolvable",
      threshold,
    };
  }

  const ratio = contrastRatio(fact.foreground, fact.background);
  if (ratio === null) {
    return {
      ...base,
      status: "unknown",
      reason: "color-unparseable",
      threshold,
    };
  }

  return {
    ...base,
    status: ratio >= min ? "pass" : "fail",
    measured: {
      contrast: round2(ratio),
      fontSizePx: fact.fontSizePx,
      fontWeight: fact.fontWeight,
      large,
    },
    threshold,
  };
}

function evaluateOverflow(fact: RenderFact, profile: RenderProfile): RenderFinding {
  const ruleId = overflowRuleId(profile);
  const base = baseFinding(fact, ruleId);
  const threshold = { type: "overflow", tolerancePx: fact.overflow?.tolerancePx ?? 1 };
  if (!fact.overflow) {
    return { ...base, status: "unknown", reason: "overflow-unmeasured", threshold };
  }
  const { horizontal, clipped, scrollWidth, clientWidth } = fact.overflow;
  return {
    ...base,
    status: horizontal || clipped ? "fail" : "pass",
    measured: { horizontal, clipped, scrollWidth, clientWidth },
    threshold,
  };
}

function evaluateFont(fact: RenderFact, profile: RenderProfile): RenderFinding {
  const ruleId = fontRuleId(profile);
  const base = baseFinding(fact, ruleId);
  const threshold = { type: "cjk-fallback-and-loaded" };
  if (fact.cjkFallback === false) {
    return { ...base, status: "fail", reason: "cjk-fallback-missing", threshold };
  }
  if (fact.fontLoaded === false) {
    return { ...base, status: "fail", reason: "font-not-loaded", threshold };
  }
  if (fact.cjkFallback === undefined || fact.fontLoaded === undefined) {
    return { ...base, status: "unknown", reason: "font-fallback-unmeasured", threshold };
  }
  return {
    ...base,
    status: "pass",
    measured: { fontFamily: fact.fontFamily ?? null },
    threshold,
  };
}

/**
 * 判定入口：输入渲染事实，输出发现（findings）与汇总。
 * 规则映射（方案 §5.2.2 / §5.3.2）：
 * - theme profile: RR-1 对比度（所有文本节点）、RR-2 CJK 溢出、RR-3 CJK 字体回退/加载；
 * - cjk profile:  CJK-R2 对比度（仅 CJK 节点）、CJK-R3 溢出、CJK-R1 字体回退/加载、
 *                 CJK-R4 深浅双模式（run 级，未跑 dark → unknown）。
 */
export function evaluateRenderFacts(input: RenderFactsInput): RenderEvaluation {
  const thresholds: RenderThresholds = {
    textContrast: input.thresholds?.textContrast ?? DEFAULT_RENDER_THRESHOLDS.textContrast,
    largeTextContrast:
      input.thresholds?.largeTextContrast ?? DEFAULT_RENDER_THRESHOLDS.largeTextContrast,
  };
  const findings: RenderFinding[] = [];

  for (const fact of input.facts) {
    const isCjk = fact.cjk ?? containsCjk(fact.locator.textSample);
    if (input.profile === "cjk") {
      if (!isCjk) continue;
      // CJK 节点才判：对比度 / 溢出 / 字体回退与加载
      findings.push(evaluateContrast(fact, input.profile, thresholds));
      findings.push(evaluateOverflow(fact, input.profile));
      findings.push(evaluateFont(fact, input.profile));
    } else {
      findings.push(evaluateContrast(fact, input.profile, thresholds));
      if (isCjk) {
        findings.push(evaluateOverflow(fact, input.profile));
        findings.push(evaluateFont(fact, input.profile));
      }
    }
  }

  let modeCoverage: RenderEvaluation["modeCoverage"];
  if (input.profile === "cjk") {
    const ran = Array.from(new Set(input.colorSchemesRan ?? []));
    const missing = ["light", "dark"].filter((m) => !ran.includes(m));
    modeCoverage = { required: ["light", "dark"], ran, missing };
    findings.push({
      ruleId: "CJK-R4.mode.both",
      severity: "error",
      status: missing.length > 0 ? "unknown" : "pass",
      routeId: "__run__",
      path: "/",
      state: "",
      viewport: "",
      colorScheme: "both",
      locator: null,
      measured: { ran },
      threshold: { required: ["light", "dark"] },
      ...(missing.length > 0
        ? { reason: "mode-missing:" + missing.join(",") }
        : {}),
      signature: signatureOf({
        ruleId: "CJK-R4.mode.both",
        routeId: "__run__",
        path: "/",
        state: "",
        viewport: "",
        colorScheme: "both",
        selector: "",
        textSample: "",
      }),
    });
  }

  const summary = { pass: 0, fail: 0, unknown: 0, total: findings.length };
  for (const f of findings) summary[f.status] += 1;

  const ok = summary.fail > 0 ? false : summary.unknown > 0 ? null : true;
  return {
    profile: input.profile,
    ruleset:
      input.profile === "cjk"
        ? "ztheme.render-rules.cjk/1"
        : "ztheme.render-rules.theme/1",
    thresholds,
    ok,
    summary,
    findings,
    ...(modeCoverage ? { modeCoverage } : {}),
  };
}
