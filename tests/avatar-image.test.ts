import assert from "node:assert/strict";
import test from "node:test";

import { centerSquareCrop } from "../utils/avatar-image";

test("横图居中裁方：切两边", () => {
  assert.deepEqual(centerSquareCrop(800, 400), { sx: 200, sy: 0, side: 400 });
});

test("竖图居中裁方：切上下", () => {
  assert.deepEqual(centerSquareCrop(400, 800), { sx: 0, sy: 200, side: 400 });
});

test("方图不偏移", () => {
  assert.deepEqual(centerSquareCrop(300, 300), { sx: 0, sy: 0, side: 300 });
});

test("非整数尺寸也按中心计算", () => {
  assert.deepEqual(centerSquareCrop(501, 300), { sx: 100.5, sy: 0, side: 300 });
});

test("非法尺寸直接拒绝", () => {
  for (const [w, h] of [
    [0, 100],
    [100, 0],
    [-100, 100],
    [Number.NaN, 100],
    [Number.POSITIVE_INFINITY, 100],
  ]) {
    assert.throws(() => centerSquareCrop(w!, h!), /图片尺寸无效/);
  }
});
