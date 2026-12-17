import { readAvatar } from "@/lib/avatar-storage";
import { IMMUTABLE_PUBLIC_CACHE } from "@/lib/http-cache";

export const runtime = "nodejs";

/**
 * 头像读取：文件名白名单 + 路径不逃出存储目录。
 * 每次上传都是新 uuid URL，所以可以一年 immutable——换头像就是换 URL，不会命中旧缓存。
 * 只暴露压缩后的 256px 图（社区本来也公开展示作者头像），不鉴权。
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ fileName: string }> }
) {
  const { fileName } = await params;
  const avatar = await readAvatar(fileName);
  if (!avatar) {
    return new Response("Not found", { status: 404 });
  }

  const bytes = new Uint8Array(
    avatar.bytes.buffer,
    avatar.bytes.byteOffset,
    avatar.bytes.byteLength
  );

  return new Response(bytes, {
    headers: {
      "Content-Type": avatar.mime,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": IMMUTABLE_PUBLIC_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
