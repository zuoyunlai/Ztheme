import assert from "node:assert/strict";
import test from "node:test";

import { areContrastResultsEqual } from "../utils/contrast-checker";

test("内容相同的对比度结果视为相等（避免用新数组触发重渲染）", () => {
  const a = [
    { id: "base", contrastRatio: 7.2 },
    { id: "card", contrastRatio: Number.NaN },
  ];
  const b = [
    { id: "base", contrastRatio: 7.2 },
    { id: "card", contrastRatio: Number.NaN },
  ];

  assert.equal(areContrastResultsEqual(a, b), true);
  assert.equal(areContrastResultsEqual(a, []), false);
  assert.equal(
    areContrastResultsEqual(a, [{ id: "base", contrastRatio: 7.3 }, a[1]]),
    false
  );
  assert.equal(
    areContrastResultsEqual(a, [{ id: "other", contrastRatio: 7.2 }, a[1]]),
    false
  );
});
