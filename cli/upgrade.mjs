/**
 * 主题锁升级的纯函数部分（批次 D）。
 *
 * 只做「比较」：把锁定时的令牌快照与站点当前令牌逐项对比，再把两次对比度
 * 判定的结果差分。不做网络、不读文件——CLI 负责取数，这里负责给出可复核的事实。
 */

/**
 * 逐项比较 { light, dark } 两份令牌表。
 * 返回按 (mode, token) 稳定排序的增删改；值相同的不出现。
 */
export function diffTokens(before, after) {
  const changes = [];
  for (const mode of ["light", "dark"]) {
    const a = before?.[mode] ?? {};
    const b = after?.[mode] ?? {};
    const tokens = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const token of [...tokens].sort()) {
      const had = Object.prototype.hasOwnProperty.call(a, token);
      const has = Object.prototype.hasOwnProperty.call(b, token);
      if (had && has && a[token] === b[token]) continue;
      if (!had) {
        changes.push({ mode, token, kind: "added", before: null, after: b[token] });
      } else if (!has) {
        changes.push({ mode, token, kind: "removed", before: a[token], after: null });
      } else {
        changes.push({ mode, token, kind: "changed", before: a[token], after: b[token] });
      }
    }
  }
  return changes;
}

export function summarizeChanges(changes) {
  const count = (kind) => changes.filter((change) => change.kind === kind).length;
  return {
    added: count("added"),
    removed: count("removed"),
    changed: count("changed"),
    total: changes.length,
  };
}

/**
 * 本地 CSS 与锁定令牌的差异（手改检测）。
 *
 * 生成文件头写着「勿手改」，但人总会改。升级前先比对本地当前值与锁定快照，
 * 有差异就要求显式 --force，避免把本地调整一口吞掉。
 */
export function localDrift(localVars, lockedTokens) {
  const drift = [];
  for (const mode of ["light", "dark"]) {
    const local = localVars?.[mode] ?? {};
    const locked = lockedTokens?.[mode] ?? {};
    const tokens = new Set([...Object.keys(local), ...Object.keys(locked)]);
    for (const token of [...tokens].sort()) {
      if (local[token] === locked[token]) continue;
      drift.push({
        mode,
        token,
        local: local[token] ?? null,
        locked: locked[token] ?? null,
      });
    }
  }
  return drift;
}

const listOf = (value) => (Array.isArray(value) ? value : []);

/**
 * 差分的身份键：scope + fg/bg。
 * 判定字符串里带 ratio.toFixed(2) 和阈值，整串比较会把「仅比值变化」
 * 误报成「新增 + 修复」，所以只按配对身份比较。
 */
const pairKeyOf = (item) => {
  const match = /^(\S+)\s+(\S+?\/\S+?)/.exec(item);
  return match ? match[1] + " " + match[2] : item;
};

/** 对比度判定的差分：新出现的问题与已修复的问题分开列，不许混成净变化数。 */
export function contrastImpact(before = {}, after = {}) {
  const added = (key) => {
    const beforeKeys = new Set(listOf(before[key]).map(pairKeyOf));
    return listOf(after[key]).filter((item) => !beforeKeys.has(pairKeyOf(item)));
  };
  const resolved = (key) => {
    const afterKeys = new Set(listOf(after[key]).map(pairKeyOf));
    return listOf(before[key]).filter((item) => !afterKeys.has(pairKeyOf(item)));
  };
  return {
    newFails: added("fails"),
    resolvedFails: resolved("fails"),
    newWarns: added("warns"),
    resolvedWarns: resolved("warns"),
    newUnknown: added("unknown"),
    resolvedUnknown: resolved("unknown"),
  };
}
