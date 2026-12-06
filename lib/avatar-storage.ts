import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * 头像落盘：与 .pglite 同级的 .uploads/avatars，docker 里一起挂卷即可。
 *
 * 文件名 = `<用户标记>__<uuid>.<ext>`：
 * - 用户标记是 userId 的 SHA-256 前 16 位，URL 不暴露真实 userId；
 * - 删除时只有标记匹配当前用户才允许，堵住「把自己 image 改成别人头像 URL
 *   再删自己头像」的跨用户删除；
 * - 旧的无标记文件名仍可读取（兼容），但永远不可删除（归属不可证）。
 */
const AVATAR_DIR = path.join(process.cwd(), ".uploads", "avatars");
const AVATAR_URL_PREFIX = "/api/avatars/";
const OWNER_TAG_RE = /^[a-f0-9]{16}$/;
const FILE_NAME_RE =
  /^(?:([a-f0-9]{16})__)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$/;

export type AvatarMime = "image/webp" | "image/jpeg";

export const MAX_AVATAR_REQUEST_BYTES = 1024 * 1024;

export type AvatarUploadLength = "ok" | "missing" | "too_large";

/**
 * 上传长度预检。
 *
 * 只看 Content-Length 不能防伪造，但拒绝「没有 Content-Length」可以挡住 chunked
 * 绕过——否则 formData() 会把整个超大 body 先读进内存，256KB 检查根本来不及。
 */
export function checkAvatarUploadLength(
  raw: string | null | undefined
): AvatarUploadLength {
  const value = Number(raw ?? "");
  if (!Number.isFinite(value) || value <= 0) return "missing";
  return value > MAX_AVATAR_REQUEST_BYTES ? "too_large" : "ok";
}

/** userId → 文件名里的短归属标记（不可逆，避免在公开 URL 暴露账号 id）。 */
export function avatarOwnerTag(userId: string): string {
  return createHash("sha256").update(userId).digest("hex").slice(0, 16);
}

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

function avatarOwnerOf(fileName: string): string | null {
  const owner = FILE_NAME_RE.exec(fileName)?.[1];
  return owner && OWNER_TAG_RE.test(owner) ? owner : null;
}

export function localAvatarPath(url: string | null | undefined): string | null {
  if (!url || !url.startsWith(AVATAR_URL_PREFIX)) return null;
  const fileName = url.slice(AVATAR_URL_PREFIX.length);
  if (!isValidAvatarFileName(fileName)) return null;

  const resolved = path.resolve(AVATAR_DIR, fileName);
  if (!resolved.startsWith(AVATAR_DIR + path.sep)) return null;
  return resolved;
}

export async function saveAvatar(userId: string, bytes: Uint8Array, mime: AvatarMime) {
  const fileName = `${avatarOwnerTag(userId)}__${randomUUID()}.${extensionForMime(mime)}`;
  await mkdir(AVATAR_DIR, { recursive: true });
  await writeFile(path.join(AVATAR_DIR, fileName), bytes);
  return { fileName, url: avatarUrlFor(fileName) };
}

/** 删除本地头像；只有文件名里的归属标记匹配 ownerUserId 时才真正 unlink。 */
export async function deleteAvatarByUrl(
  url: string | null | undefined,
  ownerUserId: string
): Promise<boolean> {
  const filePath = localAvatarPath(url);
  if (!filePath) return false;

  const owner = avatarOwnerOf(path.basename(filePath));
  if (!owner || owner !== avatarOwnerTag(ownerUserId)) return false;

  try {
    await unlink(filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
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

/**
 * 只保留该用户最近 N 个头像文件。
 *
 * 并发上传会在「读旧 URL → 写新文件 → 删旧文件」之间留下孤儿；
 * 没有配额时长期重复上传可以填满存储。这里按 mtime 保留最新 N 个，
 * 其余清理掉；失败不影响主流程（头像已经保存成功）。
 */
export async function pruneAvatarsForUser(userId: string, maxFiles = 3): Promise<number> {
  const tag = avatarOwnerTag(userId);
  let names: string[];
  try {
    names = await readdir(AVATAR_DIR);
  } catch {
    return 0;
  }

  const owned = names.filter((name) => name.startsWith(`${tag}__`) && FILE_NAME_RE.test(name));
  if (owned.length <= maxFiles) return 0;

  const entries = await Promise.all(
    owned.map(async (name) => {
      try {
        const info = await stat(path.join(AVATAR_DIR, name));
        return { name, mtime: info.mtimeMs };
      } catch {
        return null;
      }
    })
  );

  const stale = entries
    .filter((entry): entry is { name: string; mtime: number } => entry !== null)
    .sort((left, right) => right.mtime - left.mtime)
    .slice(maxFiles);

  let removed = 0;
  for (const entry of stale) {
    try {
      await unlink(path.join(AVATAR_DIR, entry.name));
      removed += 1;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return removed;
}
