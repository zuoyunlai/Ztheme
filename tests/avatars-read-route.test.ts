import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

import { deleteAvatarByUrl, saveAvatar } from "../lib/avatar-storage";

/**
 * 头像读取端点的安全契约：
 * - 只按 `<ownerTag>__<uuid>.<webp|jpg>`（或无标记的旧格式）取文件；
 * - 路径穿越、目录名、非法扩展名一律 404，不碰存储目录以外的文件；
 * - 响应带 immutable 缓存与 nosniff，MIME 由扩展名（写入时已按字节判定）决定。
 */

const AVATAR_DIR = path.join(process.cwd(), ".uploads", "avatars");

const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x43, 0xff, 0xd9]);

test("头像读取：白名单文件名与路径穿越防护", async (t) => {
  const { GET } = await import("../app/api/avatars/[fileName]/route");

  const call = (fileName: string) =>
    GET(new Request(`http://localhost/api/avatars/${encodeURIComponent(fileName)}`), {
      params: Promise.resolve({ fileName }),
    });

  const webp = await saveAvatar("reader-a", WEBP_BYTES, "image/webp");
  const jpeg = await saveAvatar("reader-b", JPEG_BYTES, "image/jpeg");

  // 旧格式（无归属标记）仍可读，用于兼容历史文件
  const legacyName = `${randomUUID()}.webp`;
  await mkdir(AVATAR_DIR, { recursive: true });
  await writeFile(path.join(AVATAR_DIR, legacyName), WEBP_BYTES);

  t.after(async () => {
    await deleteAvatarByUrl(webp.url, "reader-a");
    await deleteAvatarByUrl(jpeg.url, "reader-b");
    await unlink(path.join(AVATAR_DIR, legacyName)).catch(() => {});
  });

  // 1. 合法文件：字节、MIME、缓存头
  const webpResponse = await call(webp.fileName);
  assert.equal(webpResponse.status, 200);
  assert.equal(webpResponse.headers.get("content-type"), "image/webp");
  assert.equal(webpResponse.headers.get("content-length"), String(WEBP_BYTES.byteLength));
  assert.equal(webpResponse.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(webpResponse.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(new Uint8Array(await webpResponse.arrayBuffer()), WEBP_BYTES);

  const jpegResponse = await call(jpeg.fileName);
  assert.equal(jpegResponse.status, 200);
  assert.equal(jpegResponse.headers.get("content-type"), "image/jpeg");

  const legacyResponse = await call(legacyName);
  assert.equal(legacyResponse.status, 200);
  assert.equal(legacyResponse.headers.get("content-type"), "image/webp");

  // 2. 路径穿越与目录访问：全部 404
  const unsafeNames = [
    "../route.ts",
    "../avatars/" + webp.fileName,
    "a/../../package.json",
    "..%2F..%2Fpackage.json",
    "/etc/passwd",
    "C:\\Windows\\win.ini",
    "",
    ".",
    "..",
  ];
  for (const fileName of unsafeNames) {
    const response = await call(fileName);
    assert.equal(response.status, 404, `非法文件名必须 404：${JSON.stringify(fileName)}`);
    assert.equal(await response.text(), "Not found");
  }

  // 3. 形如 uuid 但不存在 / 扩展名或大小写不合规：404
  const invalidNames = [
    `${randomUUID()}.webp`,
    `${randomUUID().toUpperCase()}.webp`,
    `${randomUUID()}.png`,
    `${randomUUID()}.webp.png`,
    `not-a-uuid.webp`,
  ];
  for (const fileName of invalidNames) {
    assert.equal((await call(fileName)).status, 404, `非法文件名必须 404：${fileName}`);
  }
});
