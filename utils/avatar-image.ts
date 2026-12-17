import {
  canvasToBlob,
  decodeImageFile,
  supportsWebpEncoding,
} from "@/utils/ai/image-upload";
import { AVATAR_MAX_BYTES } from "@/utils/avatar-constants";

export const AVATAR_SIZE = 256;
export const AVATAR_MAX_SOURCE_BYTES = 10 * 1024 * 1024;
export const AVATAR_MAX_OUTPUT_BYTES = AVATAR_MAX_BYTES;
export const AVATAR_SOURCE_TYPES: string[] = ["image/jpeg", "image/png", "image/webp"];
export const AVATAR_SOURCE_ACCEPT = AVATAR_SOURCE_TYPES.join(",");

const OUTPUT_QUALITIES = [0.82, 0.7, 0.55];

/** 居中裁方：只裁不拉伸，横图切两边、竖图切上下 */
export function centerSquareCrop(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("图片尺寸无效");
  }
  const side = Math.min(width, height);
  return { sx: (width - side) / 2, sy: (height - side) / 2, side };
}

/**
 * 头像在浏览器里就裁成 256×256 的小图再上传：
 * 原图可能几十 MB，直接传既慢又放大服务端解析风险。
 * 只接受光栅格式——SVG 能带脚本，绝不当头像收。
 */
export async function fileToAvatarBlob(file: File): Promise<Blob> {
  if (!AVATAR_SOURCE_TYPES.includes(file.type)) {
    throw new Error("只支持 JPEG / PNG / WebP 图片");
  }
  if (file.size > AVATAR_MAX_SOURCE_BYTES) {
    throw new Error("原图不能超过 10MB");
  }

  const source = await decodeImageFile(file);
  try {
    const { sx, sy, side } = centerSquareCrop(source.width, source.height);

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("当前浏览器不支持图片处理");

    const mimeType = supportsWebpEncoding() ? "image/webp" : "image/jpeg";
    if (mimeType === "image/jpeg") {
      // JPEG 没有 alpha 通道，透明像素不铺底会变黑
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    for (const quality of OUTPUT_QUALITIES) {
      const blob = await canvasToBlob(canvas, mimeType, quality);
      if (blob.size <= AVATAR_MAX_OUTPUT_BYTES) return blob;
    }
    throw new Error("图片压缩后仍然过大，请换一张试试");
  } finally {
    if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap) {
      source.close();
    }
  }
}
