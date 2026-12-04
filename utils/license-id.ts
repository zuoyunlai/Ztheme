import licensesJson from "@/data/spdx-licenses.json";

/**
 * 许可标识符的判定（唯一真源：`data/spdx-licenses.json`）。
 *
 * 两处消费方：
 * - `scripts/check-preset-licenses.mjs`（内置预设台账门禁）——直接用 node 读同一份 JSON；
 * - `actions/community-themes.ts`（社区主题发布校验）——通过这里。
 *
 * 口径与 iTerm2-Color-Schemes 的 licenses.yml 一致：允许 `unknown` / `nonfree`
 * 显式存在（「不隐形」），但不允许自由文本或拼错的标识符。
 */

const IDENTIFIERS = new Set<string>(licensesJson.identifiers);
const SPECIAL = new Set<string>(licensesJson.special);

export const UNKNOWN_LICENSE = "unknown";
export const NONFREE_LICENSE = "nonfree";

/** 白名单里的全部合法取值（SPDX 标识符 + unknown/nonfree），UI 下拉与校验共用。 */
export const ALLOWED_LICENSES: readonly string[] = [
  ...licensesJson.identifiers,
  ...licensesJson.special,
];

/** UI 下拉里最常用的几个：放前面，避免让用户在一长串里找。 */
export const COMMON_LICENSES: readonly string[] = [
  "MIT",
  "Apache-2.0",
  "CC-BY-4.0",
  "CC0-1.0",
  UNKNOWN_LICENSE,
  NONFREE_LICENSE,
];

/** SPDX 标识符或它的 OR / AND 表达式（如 `MIT OR Apache-2.0`）。 */
export function isSpdxLicense(value: unknown): boolean {
  if (typeof value !== "string" || value.trim() === "") return false;
  const parts = value.trim().split(/\s+(?:OR|AND)\s+/);
  return parts.every((part) => IDENTIFIERS.has(part));
}

/** 台账/发布可接受的取值：SPDX（含表达式）或两个特殊值。 */
export function isAllowedLicense(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return SPECIAL.has(trimmed) || isSpdxLicense(trimmed);
}

/** 只允许可再分发的许可（打包出合规子集时用）。 */
export function isRedistributableLicense(value: unknown): boolean {
  return isSpdxLicense(value);
}

/** 来源链接：空串或 http(s) URL。 */
export function isAttributionSourceUrl(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === "" || /^https?:\/\/\S+$/.test(trimmed);
}

/** 归属说明：可空，纯文本，最多 200 字。 */
export const ATTRIBUTION_NOTE_MAX = 200;

export type AttributionInput = {
  sourceUrl?: string;
  license?: string;
  attribution?: string;
};

/** 把发布入参规整成入库值：缺省一律落 unknown，不猜上游。 */
export function normalizeAttribution(input: AttributionInput | undefined): {
  sourceUrl: string | null;
  license: string;
  attribution: string | null;
} {
  const sourceUrl = (input?.sourceUrl ?? "").trim();
  const license = (input?.license ?? UNKNOWN_LICENSE).trim();
  const attribution = (input?.attribution ?? "").trim();
  return {
    sourceUrl: sourceUrl === "" ? null : sourceUrl,
    license: license === "" ? UNKNOWN_LICENSE : license,
    attribution: attribution === "" ? null : attribution,
  };
}
