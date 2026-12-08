import { resetDbForTests } from "../db";
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { NextRequest } from "next/server";

import { user } from "../db/schema";
import { deleteAvatarByUrl, readAvatar, saveAvatar } from "../lib/avatar-storage";
import { getUserImage } from "../lib/user-service";

const ORIGIN = "http://localhost";
const ENDPOINT = ORIGIN + "/api/account/avatar";

// 合法 WebP 头：RIFF + size + WEBP；合法 JPEG：SOI ... EOI
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let client: PGlite;
let database: ReturnType<typeof drizzle>;
let auth: typeof import("../lib/auth").auth;
let POST: typeof import("../app/api/account/avatar/route").POST;
let DELETE: typeof import("../app/api/account/avatar/route").DELETE;

before(async () => {
  client = new PGlite();
  database = drizzle({ client });
  await migrate(database, { migrationsFolder: "drizzle" });
  resetDbForTests(database);
  process.env.BETTER_AUTH_SECRET = "avatar-route-test-secret-with-enough-length";
  ({ auth } = await import("../lib/auth"));
  ({ POST, DELETE } = await import("../app/api/account/avatar/route"));
});

after(async () => {
  resetDbForTests(null);
  await client.close();
});

function uploadRequest(
  cookie: string | null,
  bytes: Uint8Array,
  options: { contentLength?: string | null; fileName?: string; mime?: string } = {}
) {
  const form = new FormData();
  // 复制到独立 ArrayBuffer：File/Blob 的 BlobPart 不接受可能指向 SharedArrayBuffer 的视图
  const view = new Uint8Array(bytes.length);
  view.set(bytes);
  form.set(
    "avatar",
    new File([view.buffer], options.fileName ?? "avatar.webp", { type: options.mime ?? "image/webp" })
  );
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (options.contentLength !== null) {
    headers["content-length"] = options.contentLength ?? String(bytes.length + 512);
  }
  return new NextRequest(ENDPOINT, { method: "POST", headers, body: form });
}

function emptyUploadRequest(cookie: string) {
  return new NextRequest(ENDPOINT, {
    method: "POST",
    headers: { cookie, "content-length": "100" },
    body: new FormData(),
  });
}

function deleteRequest(cookie: string | null) {
  return new NextRequest(ENDPOINT, {
    method: "DELETE",
    headers: cookie ? { cookie } : {},
  });
}

test("avatar handler：鉴权、长度/格式/体积门禁、落盘与旧文件清理、移除头像", async () => {
  const signUp = async (email: string) => {
    const response = await auth.api.signUpEmail({
      body: { name: email, email, password: "test-password-123" },
      asResponse: true,
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    assert.ok(session?.user.id);
    return { userId: session.user.id, cookie };
  };

  const gates = await signUp("avatar-gates@example.com");
  const owner = await signUp("avatar-owner@example.com");

  // 1) 未登录：上传与移除都 401，且不写任何文件；错误体走统一结构
  const unauthenticated = await POST(uploadRequest(null, WEBP_BYTES));
  assert.equal(unauthenticated.status, 401);
  const unauthenticatedBody = (await unauthenticated.json()) as {
    code?: string;
    message?: string;
    error?: unknown;
  };
  assert.equal(unauthenticatedBody.code, "UNAUTHORIZED");
  assert.equal(unauthenticatedBody.message, "请先登录");
  assert.equal(unauthenticatedBody.error, undefined);
  assert.equal((await DELETE(deleteRequest(null))).status, 401);

  // 2) 上传门禁：缺 Content-Length → 411；请求体超 1MB → 413
  assert.equal((await POST(uploadRequest(gates.cookie, WEBP_BYTES, { contentLength: null }))).status, 411);
  assert.equal(
    (await POST(uploadRequest(gates.cookie, WEBP_BYTES, { contentLength: "2000000" }))).status,
    413
  );

  // 3) 缺文件 → 400；非 WebP/JPEG → 415；文件超 256KB → 413
  assert.equal((await POST(emptyUploadRequest(gates.cookie))).status, 400);
  const unsupported = await POST(
    uploadRequest(gates.cookie, PNG_BYTES, { fileName: "a.png", mime: "image/png" })
  );
  assert.equal(unsupported.status, 415);
  const unsupportedBody = (await unsupported.json()) as { code?: string; message?: string };
  assert.equal(unsupportedBody.code, "VALIDATION_ERROR");
  assert.equal(unsupportedBody.message, "只支持 WebP / JPEG 图片");
  const oversize = new Uint8Array(300 * 1024);
  oversize.set(WEBP_BYTES.subarray(0, 12));
  assert.equal(
    (await POST(uploadRequest(gates.cookie, oversize, { contentLength: "400000" }))).status,
    413
  );

  // 4) 成功后：user.image 落库、旧头像文件被清理、响应只含新 URL
  const previous = await saveAvatar(owner.userId, WEBP_BYTES, "image/webp");
  await database.update(user).set({ image: previous.url }).where(eq(user.id, owner.userId));

  const uploaded = await POST(uploadRequest(owner.cookie, WEBP_BYTES));
  assert.equal(uploaded.status, 200, await uploaded.clone().text());
  const { url } = (await uploaded.json()) as { url: string };
  assert.match(url, /^\/api\/avatars\/[a-f0-9]{16}__[0-9a-f-]{36}\.webp$/);
  assert.equal(await getUserImage(owner.userId), url, "user.image 必须指向新头像");
  assert.equal(
    await readAvatar(previous.fileName),
    null,
    "旧头像文件应在切换成功后清理"
  );
  assert.ok(await readAvatar(url.slice("/api/avatars/".length)), "新头像应已落盘");
  // better-auth 若随更新下发 Set-Cookie，路由必须原样透传
  const setCookie = uploaded.headers.get("set-cookie");
  if (setCookie) assert.match(setCookie, /better-auth/i);

  // 5) 移除头像：user.image 置空，文件删除
  const removed = await DELETE(deleteRequest(owner.cookie));
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.deepEqual(await removed.json(), { url: null });
  assert.equal(await getUserImage(owner.userId), null, "user.image 必须清空");
  assert.equal(await readAvatar(url.slice("/api/avatars/".length)), null, "头像文件应被删除");

  // owner 的种子文件已由上传流程清理；兜底再删一次，避免测试留下孤儿文件
  await deleteAvatarByUrl(previous.url, owner.userId);
});
