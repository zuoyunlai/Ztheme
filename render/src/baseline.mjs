/**
 * 基线构建与对比（M2，2026-12-27）。
 *
 * 基线只存「发现签名 → 状态 + 定位元数据」，不存像素金图、不存度量数值：
 * - signature 来自服务端 /r/render-check（规则 + 路由/状态/视口/配色 + 稳定定位 + 文本指纹）；
 * - 对比语义：基线非 fail → 当前 fail = 新增退化（newRegressions）；基线 fail → 当前 pass = fixed；
 *   基线 fail → 当前 fail = persisting；基线未知 → 当前未知 = newUnknown；
 *   基线里存在但本次不再出现的 fail 只计入 resolved（可能节点被移除，不冒充 fixed）。
 */
export const BASELINE_SCHEMA = "ztheme.render-baseline/1";

/** 引擎版本前两段（major.minor）一致才允许对比基线，避免规则变更造成假回归/假绿。 */
export function engineCompatible(baselineEngineVersion, currentVersion) {
  const majorMinor = (v) => String(v || "").split(".").slice(0, 2).join(".");
  return majorMinor(baselineEngineVersion) !== "" && majorMinor(baselineEngineVersion) === majorMinor(currentVersion);
}

export function buildBaseline(report, { createdAt, configDigest } = {}) {
  const findings = {};
  for (const f of report.findings || []) {
    findings[f.signature] = {
      ruleId: f.ruleId,
      routeId: f.routeId,
      path: f.path,
      state: f.state ?? "default",
      viewport: f.viewport,
      colorScheme: f.colorScheme,
      selector: f.locator?.selector ?? null,
      status: f.status,
    };
  }
  return {
    schema: BASELINE_SCHEMA,
    createdAt: createdAt || new Date().toISOString(),
    engine: { version: report.engine?.version ?? null, contract: report.engine?.contract ?? null },
    ...(configDigest ? { configDigest } : {}),
    findings,
  };
}

export function compareWithBaseline(report, baseline) {
  const base = baseline?.findings && typeof baseline.findings === "object" ? baseline.findings : {};
  const counts = {
    newRegressions: 0,
    fixed: 0,
    persisting: 0,
    newUnknown: 0,
    newFindings: 0,
    resolved: 0,
  };
  const regressions = [];
  const fixed = [];
  const newUnknown = [];
  const seen = new Set();

  for (const f of report.findings || []) {
    seen.add(f.signature);
    const b = base[f.signature];
    if (!b) {
      if (f.status === "fail") {
        counts.newRegressions += 1;
        counts.newFindings += 1;
        regressions.push(f.signature);
      } else if (f.status === "unknown") {
        counts.newUnknown += 1;
        newUnknown.push(f.signature);
      }
      continue;
    }
    if (b.status === "fail" && f.status === "pass") {
      counts.fixed += 1;
      fixed.push(f.signature);
    } else if (b.status === "fail" && f.status === "fail") {
      counts.persisting += 1;
    } else if (b.status !== "fail" && f.status === "fail") {
      counts.newRegressions += 1;
      regressions.push(f.signature);
    } else if (f.status === "unknown" && b.status !== "unknown") {
      counts.newUnknown += 1;
      newUnknown.push(f.signature);
    }
  }

  for (const [signature, b] of Object.entries(base)) {
    if (!seen.has(signature) && b && b.status === "fail") counts.resolved += 1;
  }

  return { counts, regressions, fixed, newUnknown };
}
