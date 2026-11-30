/**
 * 项目规则（.ztheme/rules.json）：校验与判定。
 *
 * 规则只表达阈值（圆角上限、间距基准），不表达严重级别——severity 只放在
 * .ztheme/audit.json 一处，避免两个文件都能改级别时出现「谁生效」的争论。
 *
 * 零依赖、纯函数、无 IO：CLI 负责读文件，这里只负责判断。
 */
export const RULES_FILE = ".ztheme/rules.json";
export const RULES_SCHEMA_VERSION = 1;

export const RULE_RADIUS = "no-excessive-radius";
export const RULE_SPACING = "no-off-grid-spacing";

const KNOWN_KEYS = ["schemaVersion", "radius", "spacing"];

/** Tailwind 默认圆角刻度（rem）。用于在越界时给出「最近的合法档」。 */
const RADIUS_TIERS = [
  ["sm", 0.125],
  ["md", 0.375],
  ["lg", 0.5],
  ["xl", 0.75],
  ["2xl", 1],
  ["3xl", 1.5],
];

/** 受间距政策约束的 Tailwind 前缀。布局尺寸（w/h/size）与字号刻意不在内。 */
const SPACING_PREFIX =
  /^(?:p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y)$/;

const fmtRem = (value) => String(Number(value.toFixed(4))) + "rem";

/** 单个值 → rem。只认 px/rem/0；负值、百分比、calc/var/em 一律 null（不猜）。 */
function remOf(value) {
  const raw = value.trim();
  if (raw === "0") return 0;
  let match = raw.match(/^(\d*\.?\d+)rem$/i);
  if (match) return parseFloat(match[1]);
  match = raw.match(/^(\d*\.?\d+)px$/i);
  if (match) return parseFloat(match[1]) / 16;
  return null;
}

/** 单个值 → px（16px = 1rem）。规则同 remOf。 */
function pxOf(value) {
  const rem = remOf(value);
  return rem === null ? null : Math.round(rem * 16 * 1e6) / 1e6;
}

const splitValues = (value) =>
  String(value)
    .split("_")
    .map((part) => part.trim())
    .filter(Boolean);

/** 多值（如 `7px_8px`）取最大；任一值判不了就整体判不了。 */
export function radiusRemOf(value) {
  let max = null;
  for (const part of splitValues(value)) {
    const rem = remOf(part);
    if (rem === null) return null;
    if (max === null || rem > max) max = rem;
  }
  return max;
}

export function spacingPxOf(value) {
  let max = null;
  for (const part of splitValues(value)) {
    const px = pxOf(part);
    if (px === null) return null;
    if (max === null || px > max) max = px;
  }
  return max;
}

/** 越界时建议「允许范围内最大的那一档」，拼回原前缀（rounded-t → rounded-t-lg）。 */
export function nearestRadiusClass(prefix, maxRem) {
  const allowed = RADIUS_TIERS.filter(([, rem]) => rem <= maxRem + 1e-9);
  if (!allowed.length) return prefix + "-none";
  return prefix + "-" + allowed[allowed.length - 1][0];
}

/** 先吸附项目基准，再换算成 Tailwind 的 4px 刻度；无法整数表示时不提供修复。 */
export function nearestSpacingClass(prefix, px, baseUnit) {
  const snappedPx = Math.max(0, Math.round(px / baseUnit) * baseUnit);
  const tailwindUnits = snappedPx / 4;
  if (!Number.isInteger(tailwindUnits)) return null;
  return prefix + "-" + tailwindUnits;
}

/**
 * 政策判定。
 * - `{ applies: false }`：这条值不归政策管（或判不了），调用方继续走通用规则。
 * - `{ applies: true, ok: true }`：合规，调用方应静默（规则的价值就是降噪）。
 * - `{ applies: true, ok: false, ... }`：越界，调用方按 `rule` 报。
 */
export function classifySize(prefix, value, policy) {
  if (!policy) return { applies: false };

  if (policy.radius && /^rounded(?:-|$)/.test(prefix)) {
    const rem = radiusRemOf(value);
    if (rem === null) return { applies: false };
    if (rem <= policy.radius.maxRem + 1e-9) return { applies: true, ok: true };
    return {
      applies: true,
      ok: false,
      rule: RULE_RADIUS,
      expected: "≤" + fmtRem(policy.radius.maxRem),
      actual: fmtRem(rem),
      suggestion: nearestRadiusClass(prefix, policy.radius.maxRem),
    };
  }

  if (policy.spacing && SPACING_PREFIX.test(prefix)) {
    const px = spacingPxOf(value);
    if (px === null) return { applies: false };
    const quotient = px / policy.spacing.baseUnit;
    if (Math.abs(quotient - Math.round(quotient)) < 1e-9) return { applies: true, ok: true };
    return {
      applies: true,
      ok: false,
      rule: RULE_SPACING,
      expected: policy.spacing.baseUnit + " 的倍数",
      actual: px + "px",
      suggestion: nearestSpacingClass(prefix, px, policy.spacing.baseUnit),
    };
  }

  return { applies: false };
}

export function validateRules(parsed) {
  const warnings = [];
  const errors = [];
  const policy = { radius: null, spacing: null };

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { policy, warnings, errors: ["rules 必须是对象"] };
  }

  for (const key of Object.keys(parsed)) {
    if (!KNOWN_KEYS.includes(key)) warnings.push("未知配置项 " + key + "（已忽略）");
  }

  if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== RULES_SCHEMA_VERSION) {
    warnings.push(
      "schemaVersion 是 " + parsed.schemaVersion + "，本工具只认识 " + RULES_SCHEMA_VERSION
    );
  }

  if (parsed.radius !== undefined) {
    if (!parsed.radius || typeof parsed.radius !== "object" || Array.isArray(parsed.radius)) {
      errors.push("radius 必须是对象");
    } else {
      const maxRem = parsed.radius.maxRem;
      if (maxRem !== undefined) {
        if (typeof maxRem !== "number" || !Number.isFinite(maxRem) || maxRem <= 0) {
          errors.push("radius.maxRem 必须是大于 0 的数字");
        } else {
          policy.radius = { maxRem };
        }
      }
      for (const key of Object.keys(parsed.radius)) {
        if (key !== "maxRem") warnings.push("未知配置项 radius." + key + "（已忽略）");
      }
    }
  }

  if (parsed.spacing !== undefined) {
    if (!parsed.spacing || typeof parsed.spacing !== "object" || Array.isArray(parsed.spacing)) {
      errors.push("spacing 必须是对象");
    } else {
      const baseUnit = parsed.spacing.baseUnit;
      if (baseUnit !== undefined) {
        if (!Number.isInteger(baseUnit) || baseUnit <= 0) {
          errors.push("spacing.baseUnit 必须是大于 0 的整数");
        } else {
          policy.spacing = { baseUnit };
        }
      }
      for (const key of Object.keys(parsed.spacing)) {
        if (key !== "baseUnit") warnings.push("未知配置项 spacing." + key + "（已忽略）");
      }
    }
  }

  return { policy, warnings, errors };
}
