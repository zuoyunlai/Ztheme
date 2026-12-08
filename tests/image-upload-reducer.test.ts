import assert from "node:assert/strict";
import { test } from "node:test";
import { imageUploadReducer } from "../hooks/use-image-upload-reducer";
import type { ImageUploadAction } from "../hooks/use-image-upload";
import type { PromptImageWithLoading } from "../hooks/use-image-upload";

const file = { name: "a.png" } as unknown as File;

function dispatch(state: PromptImageWithLoading[], action: ImageUploadAction) {
  return imageUploadReducer(state, action);
}

test("ADD：新图片进入 loading 状态并追加到末尾", () => {
  const state = dispatch([], {
    type: "ADD",
    payload: [{ url: "blob:1", file }],
  });
  assert.deepEqual(state, [{ url: "blob:1", loading: true }]);
});

test("UPDATE_URL：按临时 URL 替换并清除 loading", () => {
  const state = dispatch(
    [
      { url: "blob:1", loading: true },
      { url: "blob:2", loading: true },
    ],
    { type: "UPDATE_URL", payload: { tempUrl: "blob:1", finalUrl: "data:image/png;base64,xx" } }
  );
  assert.deepEqual(state, [
    { url: "data:image/png;base64,xx", loading: false },
    { url: "blob:2", loading: true },
  ]);
});

test("REMOVE 按索引、REMOVE_BY_URL 按 URL 过滤", () => {
  const base = [
    { url: "a", loading: false },
    { url: "b", loading: false },
    { url: "c", loading: false },
  ];
  assert.deepEqual(
    dispatch(base, { type: "REMOVE", payload: { index: 1 } }).map((image) => image.url),
    ["a", "c"]
  );
  assert.deepEqual(
    dispatch(base, { type: "REMOVE_BY_URL", payload: { url: "c" } }).map((image) => image.url),
    ["a", "b"]
  );
});

test("CLEAR 清空，INITIALIZE 直接落为已完成", () => {
  assert.deepEqual(dispatch([{ url: "a", loading: false }], { type: "CLEAR" }), []);
  assert.deepEqual(
    dispatch([], { type: "INITIALIZE", payload: [{ url: "x" }, { url: "y" }] }),
    [
      { url: "x", loading: false },
      { url: "y", loading: false },
    ]
  );
});

test("未知动作原样返回同一状态引用", () => {
  const state = [{ url: "a", loading: false }];
  const next = imageUploadReducer(state, { type: "UNKNOWN" } as unknown as ImageUploadAction);
  assert.equal(next, state);
});
