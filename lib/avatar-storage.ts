import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * 头像落盘：与 .pglite 同级的 .uploads/avatars，docker 里一起挂卷即可。
 * 文件名一律服务端 uuid，不用原始文件名，也不接受客户端路径。
 * 只处理本站 /api/avatars/<uuid>.<ext>；第三方头像 URL 不发请求、不删文件。
 */
const AVATAR_DIR = path.join(process.cwd(), ".uploads", "avatars");
const AVATAR_URL_PREFIX = "/api/avatars/";
const FILE_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/;

export type AvatarMime = "image/webp" | "image/jpeg";

/** 以字节为准，不信客户端的 Content-Type 或扩展名 */
export function detectAvatarMime(bytes: Uint8Array): AvatarMime | null {
  // WebP: "RIFF" + size + "WEBP"
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  // JPEG: SOI(FFD8) ... EOI(FFD9)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 &&
    bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9
  ) {
    return "image/jpeg";
  }
  return null;
}

export function extensionForMime(mime: AvatarMime): string {
  return mime === "image/webp" ? "webp" : "jpg";
}

export function avatarUrlFor(fileName: string): string {
  return `${AVATAR_URL_PREFIX}${fileName}`;
}

export function isValidAvatarFileName(fileName: string): boolean {
  return FILE_NAME_RE.test(fileName);
}

export function localAvatarPath(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(AVATAR_URL_PREFIX)) return null;
  const fileName = url.slice(AVATAR_URL_PREFIX.length);
  if (!isValidAvatarFileName(fileName)) return null;

  const resolved = path.resolve(AVATAR_DIR, fileName);
  if (!resolved.startsWith(AVATAR_DIR + path.sep)) return null;
  return resolved;
}

export async function saveAvatar(bytes: Uint8Array, mime: AvatarMime) {
  const fileName = `${randomUUID()}.${extensionForMime(mime)}`;
  await mkdir(AVATAR_DIR, { recursive: true });
  await writeFile(path.join(AVATAR_DIR, fileName), bytes);
  return { fileName, url: avatarUrlFor(fileName) };
}

export async function deleteAvatarByUrl(url: string | null | undefined): Promise<void> {
  const filePath = localAvatarPath(url);
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function readAvatar(fileName: string) {
  const filePath = localAvatarPath(avatarUrlFor(fileName));
  if (!filePath) return null;
  try {
    const bytes = await readFile(filePath);
    const mime: AvatarMime = fileName.endsWith(".webp") ? "image/webp" : "image/jpeg";
    return { bytes, mime };
  } catch {
    return null;
  }
}
