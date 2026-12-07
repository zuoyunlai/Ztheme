import type { ThemeStyles } from "@/types/theme";

/**
 * 版本间的令牌级差异。
 *
 * 直接对整份 styles 做 JSON diff 噪声太大：键顺序、缺失键、brand 集变化都会
 * 产出一堆无意义行。这里只按「作用域 × 令牌」比较字符串值，输出稳定排序，
 * 便于 UI 分组展示，也便于测试断言。
 */

export type TokenChangeKind = "added" | "removed" | "changed";

export interface TokenChange {
  /** light | dark | brand:<id>:light | brand:<id>:dark */
  scope: string;
  token: string;
  before: string | null;
  after: string | null;
  kind: TokenChangeKind;
}

export interface ThemeVersionDiff {
  name: { before: string; after: string; changed: boolean };
  changes: TokenChange[];
  summary: { added: number; removed: number; changed: number };
}

type TokenMap = Record<string, string | undefined>;

function scopeOrder(scope: string): number {
  if (scope === "light") return 0;
  if (scope === "dark") return 1;
  return 2;
}

function collectScopes(styles: ThemeStyles): Map<string, TokenMap> {
  const scopes = new Map<string, TokenMap>();
  scopes.set("light", styles.light as unknown as TokenMap);
  scopes.set("dark", styles.dark as unknown as TokenMap);

  const brands = styles.brands ?? {};
  for (const brandId of Object.keys(brands).sort()) {
    const brand = brands[brandId];
    if (!brand) continue;
    // 品牌集是 partial：缺键表示「沿用默认集」，这里只比较真实存在的键。
    scopes.set(`brand:${brandId}:light`, brand.light as TokenMap);
    scopes.set(`brand:${brandId}:dark`, brand.dark as TokenMap);
  }

  return scopes;
}

export function diffThemeVersions(
  before: { name: string; styles: ThemeStyles },
  after: { name: string; styles: ThemeStyles }
): ThemeVersionDiff {
  const beforeScopes = collectScopes(before.styles);
  const afterScopes = collectScopes(after.styles);

  const scopeNames = [...new Set([...beforeScopes.keys(), ...afterScopes.keys()])].sort(
    (a, b) => scopeOrder(a) - scopeOrder(b) || a.localeCompare(b)
  );

  const changes: TokenChange[] = [];

  for (const scope of scopeNames) {
    const prev = beforeScopes.get(scope) ?? {};
    const next = afterScopes.get(scope) ?? {};
    const tokens = [...new Set([...Object.keys(prev), ...Object.keys(next)])].sort();

    for (const token of tokens) {
      const from = prev[token];
      const to = next[token];
      if (from === to) continue;

      if (from === undefined) {
        changes.push({ scope, token, before: null, after: to ?? null, kind: "added" });
      } else if (to === undefined) {
        changes.push({ scope, token, before: from, after: null, kind: "removed" });
      } else {
        changes.push({ scope, token, before: from, after: to, kind: "changed" });
      }
    }
  }

  const summary = { added: 0, removed: 0, changed: 0 };
  for (const change of changes) {
    summary[change.kind] += 1;
  }

  return {
    name: {
      before: before.name,
      after: after.name,
      changed: before.name !== after.name,
    },
    changes,
    summary,
  };
}
