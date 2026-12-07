import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadGeneratedSceneRegistryItem } from "../utils/scene-blocks";

function withTempRoot(fn: (root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), "ztheme-scene-"));
  try {
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("快照文件缺失返回 null", () => {
  withTempRoot((root) => {
    assert.equal(loadGeneratedSceneRegistryItem("marketing", root), null);
  });
});

test("快照不是合法 JSON 返回 null", () => {
  withTempRoot((root) => {
    mkdirSync(join(root, "data"));
    writeFileSync(join(root, "data", "scene-blocks.generated.json"), "{not json");
    assert.equal(loadGeneratedSceneRegistryItem("marketing", root), null);
  });
});

test("命中返回整块 registry item，未知 ID 返回 null", () => {
  withTempRoot((root) => {
    mkdirSync(join(root, "data"));
    const item = {
      name: "hero",
      type: "registry:block",
      title: "Hero",
      files: [],
    };
    writeFileSync(
      join(root, "data", "scene-blocks.generated.json"),
      JSON.stringify({ hero: item })
    );
    assert.deepEqual(loadGeneratedSceneRegistryItem("hero", root), item);
    assert.equal(loadGeneratedSceneRegistryItem("missing", root), null);
  });
});

test("默认根目录可读到仓库内的 marketing 场景", () => {
  const item = loadGeneratedSceneRegistryItem("marketing");
  assert.ok(item);
  assert.equal(item.name, "marketing");
  assert.equal(item.type, "registry:block");
  assert.ok(item.files.length > 0);
});
