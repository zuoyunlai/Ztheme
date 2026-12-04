import assert from "node:assert/strict";
import test from "node:test";

import {
  ALLOWED_LICENSES,
  ATTRIBUTION_NOTE_MAX,
  COMMON_LICENSES,
  isAllowedLicense,
  isAttributionSourceUrl,
  isRedistributableLicense,
  isSpdxLicense,
  licenseLabel,
  licenseShortLabel,
  NONFREE_LICENSE,
  normalizeAttribution,
  sourceHostOf,
  UNKNOWN_LICENSE,
} from "@/utils/license-id";

test("SPDX 标识符与 OR / AND 表达式都算合法", () => {
  assert.equal(isSpdxLicense("MIT"), true);
  assert.equal(isSpdxLicense("Apache-2.0"), true);
  assert.equal(isSpdxLicense("MIT OR Apache-2.0"), true);
  assert.equal(isSpdxLicense("MIT AND Apache-2.0"), true);
  assert.equal(isSpdxLicense("Proprietary"), false);
  assert.equal(isSpdxLicense("MIT OR"), false);
  assert.equal(isSpdxLicense(""), false);
  assert.equal(isSpdxLicense(null), false);
});

test("unknown / nonfree 可以存在，但不是可再分发许可", () => {
  assert.equal(isAllowedLicense(UNKNOWN_LICENSE), true);
  assert.equal(isAllowedLicense(NONFREE_LICENSE), true);
  assert.equal(isRedistributableLicense(UNKNOWN_LICENSE), false);
  assert.equal(isRedistributableLicense(NONFREE_LICENSE), false);
  assert.equal(isRedistributableLicense("MIT"), true);
  assert.equal(isAllowedLicense("proprietary"), false);
});

test("来源链接 → host：正常解析，坏值原样返回，空值返回空串", () => {
  assert.equal(sourceHostOf("https://ethanschoonover.com/solarized"), "ethanschoonover.com");
  assert.equal(sourceHostOf("http://example.com/x"), "example.com");
  assert.equal(sourceHostOf("not a url"), "not a url");
  assert.equal(sourceHostOf(""), "");
  assert.equal(sourceHostOf(null), "");
  assert.equal(sourceHostOf(undefined), "");
});

test("来源链接：空串合法，必须是 http(s)", () => {
  assert.equal(isAttributionSourceUrl(""), true);
  assert.equal(isAttributionSourceUrl("https://ethanschoonover.com/solarized"), true);
  assert.equal(isAttributionSourceUrl("http://example.com/x"), true);
  assert.equal(isAttributionSourceUrl("ftp://example.com/x"), false);
  assert.equal(isAttributionSourceUrl("github.com/foo"), false);
  assert.equal(isAttributionSourceUrl(undefined), false);
});

test("缺省一律落 unknown，不猜上游；入库值为 null 而不是空串", () => {
  assert.deepEqual(normalizeAttribution(undefined), {
    sourceUrl: null,
    license: UNKNOWN_LICENSE,
    attribution: null,
  });
  assert.deepEqual(normalizeAttribution({ sourceUrl: "  ", license: "  " }), {
    sourceUrl: null,
    license: UNKNOWN_LICENSE,
    attribution: null,
  });
  assert.deepEqual(
    normalizeAttribution({
      sourceUrl: " https://x.test/p ",
      license: " MIT ",
      attribution: " 参考 Solarized ",
    }),
    { sourceUrl: "https://x.test/p", license: "MIT", attribution: "参考 Solarized" }
  );
});

test("展示文案：unknown 说人话，SPDX 原样，nonfree 明说不许再分发", () => {
  assert.equal(licenseLabel("unknown"), "未声明许可");
  assert.equal(licenseLabel(null), "未声明许可");
  assert.equal(licenseLabel(""), "未声明许可");
  assert.equal(licenseLabel("MIT"), "MIT");
  assert.equal(licenseLabel("nonfree"), "不允许再分发");

  assert.equal(licenseShortLabel("unknown"), "未声明");
  assert.equal(licenseShortLabel(undefined), "未声明");
  assert.equal(licenseShortLabel("nonfree"), "不可再分发");
  assert.equal(licenseShortLabel("Apache-2.0"), "Apache-2.0");
});

test("下拉候选都在白名单内，且包含两个兜底值", () => {
  for (const license of COMMON_LICENSES) {
    assert.ok(ALLOWED_LICENSES.includes(license), license + " 不在白名单");
  }
  assert.ok(COMMON_LICENSES.includes(UNKNOWN_LICENSE));
  assert.ok(COMMON_LICENSES.includes(NONFREE_LICENSE));
  assert.equal(ATTRIBUTION_NOTE_MAX, 200);
});
