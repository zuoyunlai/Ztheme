import assert from "node:assert/strict";
import test from "node:test";

import {
  PREVIEW_SCRIPT_URL,
  PREVIEW_SNIPPETS,
  createPreviewSnippets,
} from "../utils/preview-snippets";

test("五种接入片段都指向同一个脚本 URL", () => {
  const url = "https://preview.example.test/live-preview.min.js";
  const snippets = createPreviewSnippets(url);
  for (const [name, code] of Object.entries(snippets)) {
    assert.ok(code.includes(url), "片段 " + name + " 丢了脚本 URL");
  }
  assert.equal(
    snippets.html,
    '<!-- Add inside <head> -->\n<script src="' + url + '"></script>'
  );
});

test("默认URL来自站点配置，且每个片段都用它", () => {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3001";
  assert.equal(PREVIEW_SCRIPT_URL, origin + "/live-preview.min.js");
  for (const [name, code] of Object.entries(PREVIEW_SNIPPETS)) {
    assert.ok(code.includes(PREVIEW_SCRIPT_URL), "片段 " + name + " 用了别的地址");
  }
});
