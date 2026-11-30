import assert from "node:assert/strict";
import test from "node:test";

import { useEditorStore } from "../store/editor-store";
import { defaultPresets } from "../utils/theme-presets";

test("预览套用与还原都不写 history、不清 future", () => {
  useEditorStore.setState({ themeCheckpoint: null, history: [], future: [] });
  const before = useEditorStore.getState().themeState;

  // 制造一次真实编辑 + undo，得到非空 history 与 future
  useEditorStore.getState().setThemeState({
    ...before,
    styles: defaultPresets["bold-tech"].styles as never,
  });
  useEditorStore.getState().undo();

  const historyLength = useEditorStore.getState().history.length;
  const futureLength = useEditorStore.getState().future.length;
  assert.ok(futureLength > 0, "undo 后应有可 redo 的记录");

  const stylesBeforePreview = useEditorStore.getState().themeState.styles;
  const previewStyles = defaultPresets["modern-minimal"].styles as never;

  useEditorStore.getState().previewThemeStyles(previewStyles);
  assert.equal(useEditorStore.getState().themeState.styles, previewStyles);
  assert.equal(useEditorStore.getState().history.length, historyLength, "预览不应写 history");
  assert.equal(useEditorStore.getState().future.length, futureLength, "预览不应清空 redo");

  useEditorStore.getState().clearPreviewStyles();
  assert.equal(useEditorStore.getState().themeState.styles, stylesBeforePreview, "离开后应还原");
  assert.equal(useEditorStore.getState().history.length, historyLength, "还原也不应写 history");
  assert.equal(useEditorStore.getState().future.length, futureLength, "还原不应清空 redo");
});
