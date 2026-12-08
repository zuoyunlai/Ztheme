import assert from "node:assert/strict";
import test from "node:test";

import {
  areInspectorStatesEqual,
  areRectsEqual,
  createInspectorState,
  getEmptyInspectorState,
  type InspectorState,
} from "../lib/inspector/inspector-state-utils";

/**
 * inspector 的「状态没变就不重渲染」比较器。
 * 只比定位矩形四项与 class 串；DOMRect 为只读对象，测试用同形状普通对象代替。
 */

const rect = (top: number, left: number, width: number, height: number): DOMRect =>
  ({ top, left, width, height }) as unknown as DOMRect;

test("两个 null 矩形相等；一空一非空不等", () => {
  assert.equal(areRectsEqual(null, null), true);
  assert.equal(areRectsEqual(rect(0, 0, 1, 1), null), false);
  assert.equal(areRectsEqual(null, rect(0, 0, 1, 1)), false);
});

test("矩形四项全等才相等，任一不同即不等", () => {
  assert.equal(areRectsEqual(rect(1, 2, 3, 4), rect(1, 2, 3, 4)), true);
  for (const other of [rect(9, 2, 3, 4), rect(1, 9, 3, 4), rect(1, 2, 9, 4), rect(1, 2, 3, 9)]) {
    assert.equal(areRectsEqual(rect(1, 2, 3, 4), other), false);
  }
});

test("矩形相同但 class 不同：状态不等", () => {
  const a: InspectorState = { rect: rect(1, 2, 3, 4), className: "bg-primary" };
  const b: InspectorState = { rect: rect(1, 2, 3, 4), className: "bg-secondary" };
  assert.equal(areInspectorStatesEqual(a, b), false);
  assert.equal(areInspectorStatesEqual(a, { ...a }), true);
});

test("createInspectorState 把匹配的 class 用空格拼成一串", () => {
  assert.deepEqual(createInspectorState(rect(1, 2, 3, 4), ["bg-primary", "text-sm"]), {
    rect: rect(1, 2, 3, 4),
    className: "bg-primary text-sm",
  });
});

test("空状态：无矩形、空 class", () => {
  assert.deepEqual(getEmptyInspectorState(), { rect: null, className: "" });
  assert.equal(areInspectorStatesEqual(getEmptyInspectorState(), getEmptyInspectorState()), true);
});
