import assert from "node:assert/strict";
import { test } from "node:test";

import sharp from "sharp";

import { FIGMA_PREVIEW } from "../lib/figma-preview";

test("Figma 预览图声明的宽高与源文件一致", async () => {
  const meta = await sharp(`public${FIGMA_PREVIEW.src}`).metadata();
  assert.equal(meta.width, FIGMA_PREVIEW.width);
  assert.equal(meta.height, FIGMA_PREVIEW.height);
});
