import baseline from "@/data/a11y-baseline.json";

/**
 * 真机审计基线（读 data/a11y-baseline.json）。
 *
 * 为什么要入库一份：`reports/a11y/**` 是 Playwright 的可重跑产物（gitignore），
 * 但审计页、`/rules` 与 CLI 需要回答「这套主题跑没跑过、跑出几条」。
 * 基线只记计数与规则 id，不存 HTML，也不参与 verified——真机结果目前是独立一腿。
 */
export type A11yModeSummary = { nodes: number; rules: string[] };

export type A11yThemeSummary = A11yModeSummary & {
  light: A11yModeSummary;
  dark: A11yModeSummary;
};

export type A11yRouteSummary = {
  status: number;
  skipped: string | null;
  nodes: number;
  rules: string[];
};

export type A11yBaseline = {
  generatedAt: string;
  /** 报告文件的实际扫描时间（合并时间 ≠ 扫描时间）。 */
  scannedAt?: string | null;
  scan?: {
    engine: { name: string; version: string };
    themeRules: string[];
    themeTags: string[];
  };
  themes: Record<string, A11yThemeSummary>;
  routes: Record<string, A11yRouteSummary>;
  totals: { themeNodes: number; routeNodes: number; themes: number; routes: number };
};

export const A11Y_BASELINE = baseline as unknown as A11yBaseline;

export type ThemeA11yReport = {
  audited: boolean;
  generatedAt: string;
  scannedAt?: string | null;
  engine?: { name: string; version: string };
  light?: A11yModeSummary;
  dark?: A11yModeSummary;
  nodes: number;
};

/** 按 slug 取主题维度的真机结果；没跑过就如实说「未审计」，不要默认成 0 违规。 */
export function a11yForTheme(slug: string): ThemeA11yReport {
  const entry = A11Y_BASELINE.themes?.[slug];
  const evidence = {
    scannedAt: A11Y_BASELINE.scannedAt ?? null,
    engine: A11Y_BASELINE.scan?.engine,
  };
  if (!entry) {
    return { audited: false, generatedAt: A11Y_BASELINE.generatedAt, ...evidence, nodes: 0 };
  }
  return {
    audited: true,
    generatedAt: A11Y_BASELINE.generatedAt,
    ...evidence,
    light: entry.light,
    dark: entry.dark,
    nodes: entry.nodes,
  };
}

/** 站点维度的汇总，给 `/rules` 与 CLI 用。 */
export function a11ySiteSummary() {
  const { routeNodes, routes, generatedAt } = {
    routeNodes: A11Y_BASELINE.totals.routeNodes,
    routes: A11Y_BASELINE.routes,
    generatedAt: A11Y_BASELINE.generatedAt,
  };
  return {
    audited: Object.keys(routes ?? {}).length > 0,
    generatedAt,
    nodes: routeNodes,
    routes: Object.entries(routes ?? {}).map(([path, summary]) => ({
      path,
      status: summary.status,
      skipped: summary.skipped,
      nodes: summary.nodes,
      rules: summary.rules,
    })),
  };
}
