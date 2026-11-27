import assert from "node:assert/strict";
import test from "node:test";

import { resolveActiveBrand, setPersistedBrand } from "../utils/brand-selection";

const brands = { acme: {}, globex: {} };

test("URL 里写着存在的品牌时优先用它（分享链接必须压过本机记忆）", () => {
  assert.deepEqual(
    resolveActiveBrand({ urlBrand: "acme", persistedBrand: "globex", brands }),
    { brand: "acme", source: "url" }
  );
});

test("没有 URL 品牌时用这台机器上次选的", () => {
  assert.deepEqual(resolveActiveBrand({ persistedBrand: "globex", brands }), {
    brand: "globex",
    source: "persisted",
  });
});

test("两边都无效时回落到默认集", () => {
  assert.deepEqual(resolveActiveBrand({ urlBrand: "nope", persistedBrand: "gone", brands }), {
    brand: null,
    source: "none",
  });
  assert.deepEqual(resolveActiveBrand({ brands }), { brand: null, source: "none" });
});

test("品牌集还没水合（undefined）时一律不认，避免误清状态", () => {
  assert.deepEqual(resolveActiveBrand({ urlBrand: "acme", persistedBrand: "acme" }), {
    brand: null,
    source: "none",
  });
});

test("手动切到一个存在的品牌后保持住，不被回落成默认集", () => {
  assert.deepEqual(resolveActiveBrand({ currentBrand: "globex", brands }), {
    brand: "globex",
    source: "current",
  });
  // URL 和记忆仍然优先；当前选择只做兜底
  assert.deepEqual(
    resolveActiveBrand({ urlBrand: "acme", currentBrand: "globex", brands }),
    { brand: "acme", source: "url" }
  );
  // 当前选择已从品牌集里删掉时不保留
  assert.deepEqual(resolveActiveBrand({ currentBrand: "gone", brands }), {
    brand: null,
    source: "none",
  });
});

test("持久化写入按主题分开，删除时清掉该主题的键", () => {
  const map = setPersistedBrand(undefined, "theme-1", "acme");
  assert.deepEqual(map, { "theme-1": "acme" });
  const withTwo = setPersistedBrand(map, "theme-2", "globex");
  assert.deepEqual(withTwo, { "theme-1": "acme", "theme-2": "globex" });
  const cleared = setPersistedBrand(withTwo, "theme-1", null);
  assert.deepEqual(cleared, { "theme-2": "globex" });
  // 不改入参
  assert.deepEqual(withTwo, { "theme-1": "acme", "theme-2": "globex" });
});
