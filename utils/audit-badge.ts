import type { AuditBadgeState } from "./theme-audit";
import { AUDIT_STATE_COPY } from "./audit-status";

/**
 * 可嵌入徽章的 SVG 生成（纯函数，有单测）。
 *
 * 口径只有三态，且与验证报告一致；这里不重新判定，只负责措辞与画图。
 * 为什么不用第三方 badge 服务：外部图片会拿到主题状态，且多一个依赖；
 * 本站一个纯函数就能生成，缓存也好控制。
 */

export type AuditBadgeStyle = "flat" | "flat-square";

const DEFAULT_LABEL = "ztheme";
const MAX_LABEL = 32;
const HEIGHT = 20;
const CHAR_WIDTH = 6.2;
const PADDING = 10;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * label 只允许 ASCII 可打印子集：SVG 字体不含 CJK，中文会变成豆腐块；
 * 同时拒绝与三态文案相同的值，避免伪造「ztheme: verified」的外观。
 */
export function sanitizeBadgeLabel(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_LABEL;
  const value = raw.trim();
  if (!value) return DEFAULT_LABEL;
  if (!/^[A-Za-z0-9 ._/-]{1,32}$/.test(value)) return DEFAULT_LABEL;
  if (value.length > MAX_LABEL) return DEFAULT_LABEL;
  const lower = value.toLowerCase();
  if (lower === "verified" || lower === "unverified" || lower === "failing") return DEFAULT_LABEL;
  return value;
}

const widthOf = (text: string) => Math.ceil(CHAR_WIDTH * text.length + PADDING);

export function renderAuditBadgeSvg(input: {
  label?: string;
  state: AuditBadgeState;
  style?: AuditBadgeStyle;
  /** 点击徽章跳转的 URL（如 verified.json）；只有 http(s) 才包 <a>，其余忽略 */
  target?: string;
}): string {
  const label = sanitizeBadgeLabel(input.label);
  const meta = AUDIT_STATE_COPY[input.state];
  const leftWidth = widthOf(label);
  const rightWidth = widthOf(meta.text);
  const total = leftWidth + rightWidth;
  const leftMid = leftWidth / 2;
  const rightMid = leftWidth + rightWidth / 2;
  const stateTitle = `${meta.text}（${meta.detail}）`;
  const title = `${label}: ${stateTitle}`;
  const desc = `Ztheme 契约自检：${stateTitle}`;
  const base = input.style === "flat-square" ? "" : ` rx="3"`;

  const inner = [
    `<rect width="${total}" height="${HEIGHT}"${base} fill="#555"/>`,
    `<rect x="${leftWidth}" width="${rightWidth}" height="${HEIGHT}" fill="${meta.color}"/>`,
    `<g fill="#fff" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">`,
    `<text x="${leftMid}" y="15" fill="#010101" fill-opacity="0.3">${escapeXml(label)}</text>`,
    `<text x="${leftMid}" y="14">${escapeXml(label)}</text>`,
    `<text x="${rightMid}" y="15" fill="#010101" fill-opacity="0.3">${escapeXml(meta.text)}</text>`,
    `<text x="${rightMid}" y="14">${escapeXml(meta.text)}</text>`,
    `</g>`,
  ];
  // target 只有 http(s) 才包 <a>：SVG 在 <img> 里不执行链接，直接嵌 SVG 时才生效；
  // 拒绝 javascript: 等协议，防把徽章当成注入面。
  const link = input.target && /^https?:\/\//.test(input.target)
    ? `<a href="${escapeXml(input.target)}" target="_blank" rel="noopener noreferrer">${inner.join("")}</a>`
    : inner.join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${HEIGHT}" role="img" aria-label="${escapeXml(title)}">`,
    `<title>${escapeXml(title)}</title>`,
    `<desc>${escapeXml(desc)}</desc>`,
    link,
    `</svg>`,
  ].join("");
}

export const AUDIT_BADGE_STATES = Object.keys(AUDIT_STATE_COPY) as AuditBadgeState[];
