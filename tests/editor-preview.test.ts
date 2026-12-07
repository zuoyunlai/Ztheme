import assert from "node:assert/strict";
import test from "node:test";

import { useEditorStore } from "../store/editor-store";
import { defaultPresets } from "../utils/theme-presets";

test("预览套用与还原都不写 history、不清 future", () => {
  useEditorStore.setState({
    themeCheckpoint: null,
    previewSnapshot: null,
    history: [],
    future: [],
  });
  const before = useEditorStore.getState().themeState;

  // 制造一次真实编辑 + undo，得到非空 history 与 future
  useEditorStore.getState().setThemeState({
    ...before,
    styles: defaultPresets["bold-tech"]!.styles as never,
  });
  useEditorStore.getState().undo();

  const historyLength = useEditorStore.getState().history.length;
  const futureLength = useEditorStore.getState().future.length;
  assert.ok(futureLength > 0, "undo 后应有可 redo 的记录");

  const stylesBeforePreview = useEditorStore.getState().themeState.styles;
  const checkpointBeforePreview = useEditorStore.getState().themeCheckpoint;
  const previewStyles = defaultPresets["modern-minimal"]!.styles as never;

  useEditorStore.getState().previewThemeStyles(previewStyles);
  assert.equal(useEditorStore.getState().themeState.styles, previewStyles);
  assert.equal(useEditorStore.getState().history.length, historyLength, "预览不应写 history");
  assert.equal(useEditorStore.getState().future.length, futureLength, "预览不应清空 redo");
  assert.deepEqual(
    useEditorStore.getState().themeCheckpoint,
    checkpointBeforePreview,
    "预览不得改写已保存基线"
  );

  useEditorStore.getState().clearPreviewStyles();
  assert.equal(useEditorStore.getState().themeState.styles, stylesBeforePreview, "离开后应还原");
  assert.equal(useEditorStore.getState().history.length, historyLength, "还原也不应写 history");
  assert.equal(useEditorStore.getState().future.length, futureLength, "还原不应清空 redo");
  assert.deepEqual(
    useEditorStore.getState().themeCheckpoint,
    checkpointBeforePreview,
    "清理预览不得清空已保存基线"
  );
});

test("撤销/重做不移动已保存 checkpoint", () => {
  const saved = { ...useEditorStore.getState().themeState, preset: "saved" };
  const mid = { ...saved, preset: "mid" };
  const current = { ...saved, preset: "current" };

  useEditorStore.setState({
    themeState: current,
    themeCheckpoint: saved,
    previewSnapshot: null,
    history: [
      { state: saved, timestamp: 1 },
      { state: mid, timestamp: 2 },
    ],
    future: [],
  });

  useEditorStore.getState().undo();
  assert.equal(useEditorStore.getState().themeState.preset, "mid");
  assert.equal(useEditorStore.getState().themeCheckpoint, saved, "撤销不得移动 checkpoint");
  assert.equal(
    useEditorStore.getState().hasThemeChangedFromCheckpoint(),
    true,
    "撤销到未保存状态后仍应判定为已修改"
  );

  useEditorStore.getState().redo();
  assert.equal(useEditorStore.getState().themeCheckpoint, saved, "重做不得移动 checkpoint");
});

test("首访模式确定性为 light，避免 SSR 与客户端 hydration 不一致", async () => {
  const { defaultThemeState } = await import("../config/theme");
  assert.equal(defaultThemeState.currentMode, "light");
});
