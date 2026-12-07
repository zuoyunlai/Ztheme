/**
 * 字体加载注册表：每个家族一条状态，样式表只注入一次，失败可见。
 *
 * 之前的问题（实测，见 docs/reports 下 20261207 的字体栈报告）：
 * - 同一家族被内联脚本与客户端各注入一次，因为两套去重键（`link[href]` /
 *   `link[data-font-href]`）互不可见；
 * - 注入之后没有任何 `onerror`，镜像不可达 / 404 / 400 全是静默回退。
 *
 * 现在：投递方案由 `plan.ts` 决定（纯函数），这里只负责"注入一次"和"记下结果"。
 * 状态语义：
 * - `static`：随包自托管或平台自带，样式表已由 `app/layout.tsx` 静态注入，无需动作；
 * - `pending`：样式表已注入但还没 settle；
 * - `ready`：样式表加载完成（字体文件本身仍由浏览器按需下载）；
 * - `failed`：样式表加载失败，`reason` 记录原因。
 */

import { planFont, type FontPlan } from "./plan";

export type FontLoadStatus = "static" | "pending" | "ready" | "failed";

export interface FontEntry {
  family: string;
  plan: FontPlan;
  status: FontLoadStatus;
  /** 注入的样式表地址（`static` 也有，便于排查）。 */
  href?: string;
  /** 失败原因：`stylesheet` / `cjk-face` / `no-document`。 */
  reason?: string;
}

const entries = new Map<string, FontEntry>();
let failureReported = false;

function canUseDom(): boolean {
  return typeof document !== "undefined" && !!document.head;
}

function planKey(plan: FontPlan): string | null {
  switch (plan.kind) {
    case "google":
      return "google:" + plan.family;
    case "cjk-css":
      return "cjk:" + plan.family;
    case "cjk-face":
      return "face:" + plan.family;
    default:
      return null;
  }
}

function findLinkByKey(key: string): HTMLLinkElement | null {
  if (!canUseDom()) return null;
  const links = Array.from(document.head.querySelectorAll<HTMLLinkElement>("link[data-font-href]"));
  return links.find((link) => link.dataset.fontHref === key) ?? null;
}

function reportFailuresOnce(): void {
  if (failureReported || typeof console === "undefined") return;
  const failed = failedFontFamilies();
  if (failed.length === 0) return;
  failureReported = true;
  console.warn("[fonts] 字体样式表加载失败：" + failed.join("、") + "（页面已回退到系统字体）");
}

function settle(entry: FontEntry, status: FontLoadStatus, reason?: string): void {
  entry.status = status;
  if (reason) entry.reason = reason;
  if (status === "failed") reportFailuresOnce();
}

function injectStylesheet(entry: FontEntry, href: string, key: string): void {
  const existing = findLinkByKey(key);
  if (existing || !canUseDom()) {
    // 内联脚本可能已经注入过同一家族（首屏），这里只接管它的状态，不再插第二张。
    if (existing) {
      existing.addEventListener("load", () => settle(entry, "ready"), { once: true });
      existing.addEventListener("error", () => settle(entry, "failed", "stylesheet"), { once: true });
    }
    return;
  }

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.dataset.fontHref = key;
  link.dataset.fontFamily = entry.family;
  link.addEventListener("load", () => settle(entry, "ready"), { once: true });
  link.addEventListener("error", () => settle(entry, "failed", "stylesheet"), { once: true });
  document.head.appendChild(link);
  settle(entry, "pending");
}

function injectFontFace(entry: FontEntry, family: string, face: NonNullable<Extract<FontPlan, { kind: "cjk-face" }>["face"]>): void {
  if (!canUseDom()) return;
  const key = "face:" + family;
  if (document.head.querySelector(`style[data-font-face="${key}"]`)) {
    settle(entry, "ready");
    return;
  }
  const style = document.createElement("style");
  style.dataset.fontFace = key;
  style.textContent =
    `@font-face{font-family:"${family}";` +
    `src:url("${face.url}") format("woff2");` +
    `font-weight:${face.weight ?? "400"};` +
    `font-style:${face.style ?? "normal"};` +
    `font-display:swap;}`;
  document.head.appendChild(style);
  // 单文件 @font-face 无法用事件观测，标记 ready（真正的网络失败由浏览器静默回退）。
  settle(entry, "ready");
}

/**
 * 确保某个家族已按方案投递；返回该家族的状态条目。
 * 同一家族只注入一次（以家族名为键），与内联脚本共用 `data-font-href` 去重。
 */
export function loadFont(family: string): FontEntry | null {
  const name = typeof family === "string" ? family.trim() : "";
  if (!name) return null;

  const cached = entries.get(name);
  if (cached) return cached;

  const plan = planFont(name);
  if (!plan) return null;

  const entry: FontEntry = {
    family: name,
    plan,
    status: "static",
    href: "href" in plan ? plan.href : undefined,
  };
  entries.set(name, entry);

  if (!canUseDom()) {
    // SSR / node 环境下不判失败：这里只是还没有 DOM 可用。
    settle(entry, "pending");
    return entry;
  }

  const key = planKey(plan);
  switch (plan.kind) {
    case "google":
    case "cjk-css":
      if (key) injectStylesheet(entry, plan.href, key);
      break;
    case "cjk-face":
      injectFontFace(entry, name, plan.face);
      break;
    default:
      // system / local：样式表已存在，无需注入。
      break;
  }

  return entry;
}

/** 读某个家族的状态（未加载过返回 undefined）。 */
export function getFontEntry(family: string): FontEntry | undefined {
  return entries.get(typeof family === "string" ? family.trim() : "");
}

/** 当前所有失败家族，供调试与开发期告警使用。 */
export function failedFontFamilies(): string[] {
  return [...entries.values()]
    .filter((entry) => entry.status === "failed")
    .map((entry) => entry.family);
}

/** 快照（只读），便于排查"这个家族到底走了哪条通道"。 */
export function fontRegistrySnapshot(): FontEntry[] {
  return [...entries.values()].map((entry) => ({ ...entry }));
}
