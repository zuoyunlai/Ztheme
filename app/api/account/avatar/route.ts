import {
  checkAvatarUploadLength,
  deleteAvatarByUrl,
  detectAvatarMime,
  pruneAvatarsForUser,
  saveAvatar,
} from "@/lib/avatar-storage";
import { auth } from "@/lib/auth";
import { jsonError } from "@/lib/error-response";
import { createLogger } from "@/lib/logger";
import { getCurrentSession } from "@/lib/shared";
import { getUserImage } from "@/lib/user-service";
import { rateLimit } from "@/lib/rate-limit";
import { AVATAR_MAX_BYTES } from "@/utils/avatar-constants";
import { NextResponse } from "next/server";

const logger = createLogger("avatar");

export const runtime = "nodejs";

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

/** 头像写操作（上传与移除）共用的会话校验与限流。 */
async function authorizeAvatarMutation(
  request: Request
): Promise<{ userId: string } | { response: Response }> {
  const session = await getCurrentSession(request);
  if (!session?.user) {
    return { response: jsonError("UNAUTHORIZED", "请先登录", undefined, 401) };
  }

  // 头像写操作会改库、写盘或删盘：每用户每分钟最多 10 次，避免重复上传/并发孤儿刷盘。
  const limited = await rateLimit(`avatar:${session.user.id}`, {
    limit: 10,
    windowSeconds: 60,
  });
  if (!limited.success) {
    const response = jsonError(
      "RATE_LIMITED",
      "头像操作过于频繁，请稍后再试",
      undefined,
      429
    );
    response.headers.set("Retry-After", "60");
    return { response };
  }

  return { userId: session.user.id };
}

/**
 * 切换 user.image，并在成功后清理旧头像与并发/失败留下的孤儿文件。
 * 清理失败只记录日志，不影响头像已经生效的主流程。
 */
async function applyAvatarChange(
  request: Request,
  userId: string,
  previous: string | null,
  nextImage: string | null
): Promise<string | null> {
  const setCookie = await updateUserImage(request, nextImage);

  await deleteAvatarByUrl(previous, userId).catch((error) => {
    logger.warn("旧头像清理失败", { error: error instanceof Error ? error.message : String(error) });
  });
  // 并发上传/失败回滚可能留下孤儿；按用户保留最近 3 个，其余清掉。
  await pruneAvatarsForUser(userId).catch((error) => {
    logger.warn("孤儿头像清理失败", { error: error instanceof Error ? error.message : String(error) });
  });

  return setCookie;
}

export async function POST(request: Request) {
  const authResult = await authorizeAvatarMutation(request);
  if ("response" in authResult) return authResult.response;
  const { userId } = authResult;

  const lengthCheck = checkAvatarUploadLength(request.headers.get("content-length"));
  if (lengthCheck === "missing") {
    return jsonError("VALIDATION_ERROR", "缺少 Content-Length，请使用普通表单上传", undefined, 411);
  }
  if (lengthCheck === "too_large") {
    return jsonError("VALIDATION_ERROR", "请求体过大", undefined, 413);
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!(file instanceof File)) {
    return jsonError("VALIDATION_ERROR", "缺少头像文件", undefined, 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > AVATAR_MAX_BYTES) {
    return jsonError("VALIDATION_ERROR", "头像不能超过 256KB", undefined, 413);
  }
  const mime = detectAvatarMime(bytes);
  if (!mime) {
    return jsonError("VALIDATION_ERROR", "只支持 WebP / JPEG 图片", undefined, 415);
  }

  // userId 只来自 session；旧 URL 先读出来，等新头像生效后再删
  const previous = await getUserImage(userId);
  const saved = await saveAvatar(userId, bytes, mime);

  let setCookie: string | null;
  try {
    setCookie = await applyAvatarChange(request, userId, previous, saved.url);
  } catch (error) {
    await deleteAvatarByUrl(saved.url, userId).catch(() => {});
    throw error;
  }

  return jsonWithCookie({ url: saved.url }, setCookie);
}

export async function DELETE(request: Request) {
  const authResult = await authorizeAvatarMutation(request);
  if ("response" in authResult) return authResult.response;
  const { userId } = authResult;

  const previous = await getUserImage(userId);
  const setCookie = await applyAvatarChange(request, userId, previous, null);

  return jsonWithCookie({ url: null }, setCookie);
}
