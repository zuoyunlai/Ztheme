import { createHash } from "node:crypto";

/**
 * verified.json 的单一构造器与指纹。
 *
 * 生成器（gen-verified）与门禁（check-verified）必须用同一份构造逻辑：
 * 门禁只比 ok 会漏掉 a11y / CJK / 规则明细的陈旧发布；指纹把整份结论
 * 变成可比较的字节。
 */
export type VerifiedChecks = {
  version?: string | number;
  boundary?: number;
  apca?: { version?: string };
};

export type VerificationLike = {
  ok: boolean;
  contrast: {
    ok: boolean;
    fails: string[];
    unknown: string[];
    accepted: string[];
    expired: string[];
  };
  rules: { ok: boolean; basis: "curated" | "derived"; failed: string[] };
  cjk: { ok: boolean; checks: unknown[] };
};

export type A11yLike = {
  audited: boolean;
  generatedAt: string;
  light?: unknown;
  dark?: unknown;
  nodes: number;
};

export type VerifiedDoc = {
  schema: "ztheme.verified/1";
  slug: string;
  generatedAt: string;
  source: { commit: string; checksVersion: string; apcaVersion: string };
  ok: boolean;
  badgeState: "verified" | "unverified" | "failing";
  contrast: {
    ok: boolean;
    fails: string[];
    unknown: string[];
    accepted: string[];
    expired: string[];
    boundary?: number;
  };
  rules: { ok: boolean; basis: "curated" | "derived"; failed: string[] };
  cjk: { ok: boolean; checks: unknown[] };
  a11y: A11yLike;
  reproduce: string;
  fingerprint?: string;
};

export function badgeStateOfVerification(report: VerificationLike): VerifiedDoc["badgeState"] {
  if (report.ok) return "verified";
  const failureCount =
    report.contrast.fails.length + report.rules.failed.length + (report.cjk.ok ? 0 : 1);
  if (failureCount > 0) return "failing";
  return report.contrast.unknown.length > 0 ? "unverified" : "failing";
}

export function buildVerifiedDoc(input: {
  slug: string;
  generatedAt: string;
  commit: string;
  checks: VerifiedChecks;
  report: VerificationLike;
  a11y: A11yLike;
}): VerifiedDoc {
  const { report, checks } = input;
  return {
    schema: "ztheme.verified/1",
    slug: input.slug,
    generatedAt: input.generatedAt,
    source: {
      commit: input.commit,
      checksVersion: String(checks.version ?? "unknown"),
      apcaVersion: String(checks.apca?.version ?? "unknown"),
    },
    ok: report.ok,
    badgeState: badgeStateOfVerification(report),
    contrast: {
      ok: report.contrast.ok,
      fails: report.contrast.fails,
      unknown: report.contrast.unknown,
      accepted: report.contrast.accepted,
      expired: report.contrast.expired,
      boundary: checks.boundary,
    },
    rules: {
      ok: report.rules.ok,
      basis: report.rules.basis,
      failed: report.rules.failed,
    },
    cjk: { ok: report.cjk.ok, checks: report.cjk.checks },
    a11y: input.a11y,
    reproduce: `POST {base}/r/check with /r/themes/${input.slug} tokens`,
  };
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonical((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** 对除 fingerprint 外的整份结论做稳定序列化后取 SHA-256。 */
export function fingerprintOf(doc: VerifiedDoc): string {
  const { fingerprint: _fingerprint, ...rest } = doc;
  return createHash("sha256").update(JSON.stringify(canonical(rest))).digest("hex").slice(0, 32);
}
