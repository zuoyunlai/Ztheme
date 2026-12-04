#!/usr/bin/env node
/**
 * 逐主题许可台账门禁（R-01）。
 *
 * 来源：iTerm2-Color-Schemes 的 licenses.yml + check_licenses.py
 * （https://github.com/mbadolato/iTerm2-Color-Schemes）。抄的是机制，不是条目。
 *
 * 为什么要有这张表：内置预设是**对外分发面**（`/r/themes/<slug>`、`/llms.txt`、
 * `registry.json`、CLI 离线包）。仓库级 NOTICE 只说明「本仓 fork 自谁」，
 * 说明不了「这一套的配色从哪来、能不能再分发」。一旦做白标或离线包，
 * 这个缺口就从形式问题变成实际成本。
 *
 * 判定口径（刻意宽松）：要求的是**不隐形**，不是**必须干净**。
 * 允许 `unknown` / `nonfree` 显式存在；不允许的是「有条目但没登记」
 * 和「登记了但格式不对」。
 *
 * 用法：
 *   node scripts/check-preset-licenses.mjs
 *   node scripts/check-preset-licenses.mjs --ledger <path> --index <path>   # 测试夹具用
 */
import { readFileSync } from "node:fs";

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};

const LEDGER_PATH = argOf("--ledger", "data/preset-licenses.json");
const INDEX_PATH = argOf("--index", "data/preset-index.json");
const UPSTREAM_PATH = argOf("--upstreams", "data/upstream-palettes.json");

const UNKNOWN = "unknown";
const NONFREE = "nonfree";

/**
 * 许可白名单的真源是 data/spdx-licenses.json（与 utils/license-id.ts、社区主题发布校验共用）。
 * 这里不保留副本：两处各维护一张表，迟早会漂。
 */
const LICENSE_LIST_PATH = argOf("--license-list", "data/spdx-licenses.json");
let licenseList;
try {
  licenseList = JSON.parse(readFileSync(LICENSE_LIST_PATH, "utf8"));
} catch (error) {
  console.error("[check:licenses] 读不到或解析失败：" + LICENSE_LIST_PATH + "（" + error.message + "）");
  process.exit(2);
}
const SPDX_LICENSES = new Set(licenseList.identifiers ?? []);
if (!SPDX_LICENSES.size) {
  console.error("[check:licenses] " + LICENSE_LIST_PATH + " 里没有 identifiers");
  process.exit(2);
}
for (const special of [UNKNOWN, NONFREE]) {
  if (!(licenseList.special ?? []).includes(special)) {
    console.error("[check:licenses] " + LICENSE_LIST_PATH + " 的 special 缺少 " + special);
    process.exit(2);
  }
}

const REQUIRED_KEYS = ["license", "source"];
const OPTIONAL_KEYS = ["note", "provenance"];
const PROVENANCE_KEYS = ["upstream", "chromaticHits", "checkedAt"];

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error("[check:licenses] 读不到或解析失败：" + path + "（" + error.message + "）");
    process.exit(2);
  }
};

/** SPDX 标识符或它们的 OR / AND 表达式（如 "MIT OR Apache-2.0"）。 */
const isSpdx = (id) => {
  if (typeof id !== "string" || id.trim() === "") return false;
  const parts = id.trim().split(/\s+(?:OR|AND)\s+/);
  return parts.every((part) => SPDX_LICENSES.has(part));
};

const isAllowedLicense = (id) => id === UNKNOWN || id === NONFREE || isSpdx(id);

const isRedistributable = (entry) =>
  entry && typeof entry === "object" && isSpdx(entry.license);

const ledger = readJson(LEDGER_PATH);
const index = readJson(INDEX_PATH);
const upstream = readJson(UPSTREAM_PATH);
const upstreamIds = new Set(
  Array.isArray(upstream.palettes) ? upstream.palettes.map((p) => p.id) : []
);

const errors = [];

if (ledger.schemaVersion !== 1) {
  errors.push("preset-licenses.json: schemaVersion 必须是 1");
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ledger.verifiedAt ?? ""))) {
  errors.push("preset-licenses.json: verifiedAt 必须是 YYYY-MM-DD");
}

const items = ledger.items;
if (!items || typeof items !== "object" || Array.isArray(items)) {
  console.error("[check:licenses] preset-licenses.json: items 必须是「slug → 条目」的映射");
  process.exit(1);
}

const indexItems = Array.isArray(index.items) ? index.items : [];
const slugs = new Set();
for (const item of indexItems) {
  if (!item || typeof item.slug !== "string" || item.slug.trim() === "") {
    errors.push("preset-index.json: 存在没有 slug 的条目");
    continue;
  }
  slugs.add(item.slug);
}
if (slugs.size === 0) {
  console.error("[check:licenses] preset-index.json 里没有预设；先跑 npm run gen:preset-index");
  process.exit(2);
}

for (const slug of [...slugs].sort()) {
  if (!Object.prototype.hasOwnProperty.call(items, slug)) {
    errors.push(slug + "：预设存在，但 preset-licenses.json 里没有条目");
  }
}
for (const slug of Object.keys(items).sort()) {
  if (!slugs.has(slug)) {
    errors.push(slug + "：台账里有条目，但没有这个预设（改名或删除后忘同步？）");
  }
}

for (const [slug, entry] of Object.entries(items).sort(([a], [b]) => a.localeCompare(b))) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    errors.push(slug + "：条目必须是含 license 与 source 的对象");
    continue;
  }
  const keys = Object.keys(entry);
  for (const key of REQUIRED_KEYS) {
    if (!keys.includes(key)) errors.push(slug + "：缺少 " + key);
  }
  for (const key of keys) {
    if (!REQUIRED_KEYS.includes(key) && !OPTIONAL_KEYS.includes(key)) {
      errors.push(slug + "：多余字段 " + key);
    }
  }
  if ("license" in entry && !isAllowedLicense(entry.license)) {
    errors.push(
      slug + "：license " + JSON.stringify(entry.license) +
        " 既不是白名单里的 SPDX 标识符、也不是 " + UNKNOWN + " 或 " + NONFREE
    );
  }
  if ("source" in entry) {
    const source = entry.source;
    const ok = typeof source === "string" && (source === "" || /^https?:\/\//.test(source));
    if (!ok) errors.push(slug + "：source 必须是 http(s) URL 或空串（本仓原创填空串 + note 说明）");
  }
  if ("note" in entry && typeof entry.note !== "string") {
    errors.push(slug + "：note 必须是文本");
  }
  if ("provenance" in entry) {
    const provenance = entry.provenance;
    if (!provenance || typeof provenance !== "object" || Array.isArray(provenance)) {
      errors.push(slug + "：provenance 必须是对象");
    } else {
      for (const key of Object.keys(provenance)) {
        if (!PROVENANCE_KEYS.includes(key)) errors.push(slug + "：provenance 多余字段 " + key);
      }
      if (typeof provenance.upstream !== "string" || provenance.upstream === "") {
        errors.push(slug + "：provenance.upstream 必须是非空字符串（语料 id）");
      } else if (!upstreamIds.has(provenance.upstream)) {
        errors.push(
          slug + "：provenance.upstream " + JSON.stringify(provenance.upstream) +
            " 不在语料里（可选：" + [...upstreamIds].join(" / ") + "）"
        );
      }
      if ("chromaticHits" in provenance && !Number.isInteger(provenance.chromaticHits)) {
        errors.push(slug + "：provenance.chromaticHits 必须是整数");
      }
      if ("checkedAt" in provenance && !/^\d{4}-\d{2}-\d{2}$/.test(String(provenance.checkedAt))) {
        errors.push(slug + "：provenance.checkedAt 必须是 YYYY-MM-DD");
      }
    }
  }
}

if (errors.length) {
  console.error("[check:licenses] 台账不通过，共 " + errors.length + " 条：");
  for (const error of errors) console.error("  × " + error);
  process.exit(1);
}

const entries = Object.values(items);
const unknownCount = entries.filter((e) => e.license === UNKNOWN).length;
const nonfreeCount = entries.filter((e) => e.license === NONFREE).length;
const redistributable = entries.filter(isRedistributable).length;
console.log(
  "[check:licenses] 通过：" + entries.length + " 套（SPDX " + redistributable +
    " / unknown " + unknownCount + " / nonfree " + nonfreeCount + "）"
);
