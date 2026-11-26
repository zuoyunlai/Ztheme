import assert from "node:assert/strict";
import test from "node:test";

import {
  avatarUrlFor,
  deleteAvatarByUrl,
  detectAvatarMime,
  extensionForMime,
  isValidAvatarFileName,
  localAvatarPath,
  readAvatar,
  saveAvatar,
} from "../lib/avatar-storage";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

// 合法 WebP 头：RIFF + size + WEBP
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
// 合法 JPEG：SOI ... EOI
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test("按字节识别格式，不信扩展名", () => {
  assert.equal(detectAvatarMime(WEBP_BYTES), "image/webp");
  assert.equal(detectAvatarMime(JPEG_BYTES), "image/jpeg");
  assert.equal(detectAvatarMime(PNG_BYTES), null);
  assert.equal(detectAvatarMime(new Uint8Array([])), null);
  assert.equal(detectAvatarMime(new TextEncoder().encode("<svg></svg>")), null);
});

test("扩展名由真实格式决定", () => {
  assert.equal(extensionForMime("image/webp"), "webp");
  assert.equal(extensionForMime("image/jpeg"), "jpg");
});

test("文件名白名单", () => {
  assert.equal(isValidAvatarFileName(`${UUID}.webp`), true);
  assert.equal(isValidAvatarFileName(`${UUID}.jpg`), true);
  assert.equal(isValidAvatarFileName(`${UUID}.png`), false);
  assert.equal(isValidAvatarFileName(`${UUID}.svg`), false);
  assert.equal(isValidAvatarFileName(`../${UUID}.webp`), false);
  assert.equal(isValidAvatarFileName("not-a-uuid.webp"), false);
  assert.equal(isValidAvatarFileName(""), false);
});

test("只认本站本地头像 URL", () => {
  const url = avatarUrlFor(`${UUID}.webp`);
  const path = localAvatarPath(url);
  assert.ok(path, "本地 URL 应解析出路径");
  assert.ok(path.includes(".uploads"));

  assert.equal(localAvatarPath("https://avatars.githubusercontent.com/u/1"), null);
  assert.equal(localAvatarPath("/api/avatars/../../secret"), null);
  assert.equal(localAvatarPath("/api/avatars/not-a-uuid.webp"), null);
  assert.equal(localAvatarPath(""), null);
  assert.equal(localAvatarPath(null), null);
  assert.equal(localAvatarPath(undefined), null);
});

test("落盘 → 读取 → 删除闭环", async () => {
  const saved = await saveAvatar(WEBP_BYTES, "image/webp");
  assert.equal(isValidAvatarFileName(saved.fileName), true);

  const read = await readAvatar(saved.fileName);
  assert.ok(read, "刚保存的头像应能读回");
  assert.equal(read.mime, "image/webp");
  assert.deepEqual(new Uint8Array(read.bytes), WEBP_BYTES);

  await deleteAvatarByUrl(saved.url);
  assert.equal(await readAvatar(saved.fileName), null);

  // 重复删除按幂等成功；外链绝不碰
  await deleteAvatarByUrl(saved.url);
  await deleteAvatarByUrl("https://example.com/a.webp");
});
