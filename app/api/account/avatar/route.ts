import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import {
  checkAvatarUploadLength,
  deleteAvatarByUrl,
  detectAvatarMime,
  pruneAvatarsForUser,
  saveAvatar,
} from "@/lib/avatar-storage";
import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const MAX_AVATAR_BYTES = 256 * 1024;

/**
 * 更新 user.image，并透传 better-auth 的 Set-Cookie。
 * 走 auth.api 而不是直接 db.update：开了 cookie cache 后，
 * 浏览器里的会话 cookie 也得跟着换，否则头像一直是旧的。
 */
async function updateUserImage(request: Request, image: string | null) {
  const { headers } = await auth.api.updateUser({
    // 类型只声明了 image?: string，运行时（z.record）会原样透传 null——移除头像靠它
    body: { image: image as string },
    headers: request.headers,
    returnHeaders: true,
  });
  return headers.get("set-cookie");
}

function jsonWithCookie(body: object, setCookie: string | null) {
  const response = NextResponse.json(body);
  if (setCookie) response.headers.set("set-cookie", setCookie);
  return response;
}

/** 旧头像从库里现查：session 里的 image 可能是缓存过的 */
async function currentImage(userId: string) {
  const [row] = await db
    .select({ image: userTable.image })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);
  return row?.image ?? null;
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }

  // 头像上传是写盘操作：每用户每分钟最多 10 次，避免重复上传/并发孤儿刷盘。
  const limited = await rateLimit(`avatar:${session.user.id}`, {
    limit: 10,
    windowSeconds: 60,
  });
  if (!limited.success) {
    return NextResponse.json(
      { error: "头像上传过于频繁，请稍后再试" },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  const lengthCheck = checkAvatarUploadLength(request.headers.get("content-length"));
  if (lengthCheck === "missing") {
    return NextResponse.json({ error: "缺少 Content-Length，请使用普通表单上传" }, { status: 411 });
  }
  if (lengthCheck === "too_large") {
    return NextResponse.json({ error: "请求体过大" }, { status: 413 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "缺少头像文件" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > MAX_AVATAR_BYTES) {
    return NextResponse.json({ error: "头像不能超过 256KB" }, { status: 413 });
  }
  const mime = detectAvatarMime(bytes);
  if (!mime) {
    return NextResponse.json({ error: "只支持 WebP / JPEG 图片" }, { status: 415 });
  }

  // userId 只来自 session；旧 URL 先读出来，等新头像生效后再删
  const previous = await currentImage(session.user.id);
  const saved = await saveAvatar(session.user.id, bytes, mime);

  let setCookie: string | null;
  try {
    setCookie = await updateUserImage(request, saved.url);
  } catch (error) {
    await deleteAvatarByUrl(saved.url, session.user.id).catch(() => {});
    throw error;
  }

  await deleteAvatarByUrl(previous, session.user.id).catch((error) => {
    console.warn("[avatar] 旧头像清理失败", error);
  });
  // 并发上传/失败回滚可能留下孤儿；按用户保留最近 3 个，其余清掉。
  await pruneAvatarsForUser(session.user.id).catch((error) => {
    console.warn("[avatar] 孤儿头像清理失败", error);
  });

  return jsonWithCookie({ url: saved.url }, setCookie);
}

export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }

  const previous = await currentImage(session.user.id);
  const setCookie = await updateUserImage(request, null);
  await deleteAvatarByUrl(previous, session.user.id).catch(() => {});
  await pruneAvatarsForUser(session.user.id).catch(() => {});

  return jsonWithCookie({ url: null }, setCookie);
}
