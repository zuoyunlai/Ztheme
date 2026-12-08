import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COMMUNITY_THEME_TAGS,
  MAX_CHAT_REQUEST_BYTES,
  MAX_IMAGE_FILE_SIZE,
  MAX_SVG_FILE_SIZE,
  MAX_TAGS_PER_THEME,
  OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS,
  OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS,
  OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS,
  PRO_PACK_DAYS,
  PRO_PACK_PRICE_CENTS,
} from "../lib/constants";
import { THEME_TAG_LABELS } from "../utils/theme-tag-labels";

test("社区标签与中文名一一对应：无缺名、无多余、无重复", () => {
  assert.equal(new Set(COMMUNITY_THEME_TAGS).size, COMMUNITY_THEME_TAGS.length);
  const labels = Object.keys(THEME_TAG_LABELS);
  for (const tag of COMMUNITY_THEME_TAGS) {
    assert.ok(tag in THEME_TAG_LABELS, `缺少标签中文名：${tag}`);
  }
  assert.deepEqual([...COMMUNITY_THEME_TAGS].sort(), labels.sort());
  assert.ok(MAX_TAGS_PER_THEME > 0 && MAX_TAGS_PER_THEME < COMMUNITY_THEME_TAGS.length);
});

test("上传与请求体上限：SVG 小于图片，聊天请求低于 Serverless 4.5MB 硬限", () => {
  assert.ok(MAX_SVG_FILE_SIZE < MAX_IMAGE_FILE_SIZE);
  assert.ok(MAX_CHAT_REQUEST_BYTES < 4.5 * 1024 * 1024);
});

test("专业版时长包：正天数与正价格", () => {
  assert.ok(Number.isInteger(PRO_PACK_DAYS) && PRO_PACK_DAYS > 0);
  assert.ok(Number.isInteger(PRO_PACK_PRICE_CENTS) && PRO_PACK_PRICE_CENTS > 0);
});

test("OAuth 过期时间有序：授权码 < 访问令牌 < 刷新令牌", () => {
  assert.ok(OAUTH_AUTHORIZATION_CODE_EXPIRY_SECONDS < OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS);
  assert.ok(OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS < OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS);
  assert.equal(OAUTH_ACCESS_TOKEN_EXPIRY_SECONDS, 3600);
  assert.equal(OAUTH_REFRESH_TOKEN_EXPIRY_SECONDS, 60 * 60 * 24 * 30);
});
