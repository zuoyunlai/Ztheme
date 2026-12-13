import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import test from "node:test";

import { JSDOM } from "jsdom";

import { defaultThemeState } from "../config/theme";
import type { Theme } from "../types/theme";
import type { VerificationSummary } from "../utils/verification-summary";

/**
 * 主题卡片的组件级测试：真渲染 Radix 菜单/对话框，只把数据与副作用打桩。
 *
 * 打桩范围刻意收窄到「组件外侧」：
 * - @/hooks/themes        记录 mutate 的载荷，并按约定触发 onSuccess
 * - @/actions/*           发布/标签/验证的返回值
 * - @/store/editor-store  主题状态与检查点写入
 * - use-toast / next/link / ThemePreview / TagSelector / AttributionFields
 *
 * 菜单项、对话框、按钮的展开与点击全部走真实组件（含 Radix 的 Portal 与焦点管理），
 * 这样「点了菜单却没打开对话框」「成功后对话框不关」这类回归能被抓到。
 */

type CardCall = { name: string; payload?: unknown };

type CardMocks = {
  calls: CardCall[];
  toasts: unknown[];
  communityData: unknown;
  verifyCalls: number;
  verifyResult: unknown;
  versions: unknown[];
};

const globalRef = globalThis as typeof globalThis & {
  __themeCard?: CardMocks;
  IS_REACT_ACT_ENVIRONMENT?: boolean;
};

const moduleWithHooks = nodeModule as typeof nodeModule & {
  registerHooks(hooks: {
    resolve: (
      specifier: string,
      context: unknown,
      nextResolve: (specifier: string, context: unknown) => unknown
    ) => unknown;
    load: (
      url: string,
      context: unknown,
      nextLoad: (url: string, context: unknown) => unknown
    ) => unknown;
  }): { deregister(): void };
};

const HOOKS_STUB = `
function mutation(name) {
  return {
    isPending: false,
    mutate(payload, options) {
      const mocks = globalThis.__themeCard;
      mocks.calls.push({ name, payload });
      options?.onSuccess?.(undefined);
    },
  };
}

export function useDeleteTheme() { return mutation("deleteTheme"); }
export function usePublishTheme() { return mutation("publish"); }
export function useUnpublishTheme() { return mutation("unpublish"); }
export function useUpdateCommunityThemeTags() { return mutation("updateTags"); }
export function useRestoreThemeVersion() { return mutation("restoreVersion"); }
export function useThemeVersions() {
  return { data: globalThis.__themeCard.versions, isLoading: false };
}
export function useThemeVersionDiff() {
  return { data: undefined, isLoading: false };
}
`;

const EDITOR_STORE_STUB = `
const themeState = { currentMode: "light", styles: {}, preset: "preset-1" };
const store = {
  themeState,
  setThemeState(next) {
    globalThis.__themeCard.calls.push({ name: "setThemeState", payload: next });
  },
  saveThemeCheckpoint() {
    globalThis.__themeCard.calls.push({ name: "saveThemeCheckpoint" });
  },
};
export function useEditorStore(selector) {
  return selector ? selector(store) : store;
}
useEditorStore.getState = () => store;
`;

const TOAST_STUB = `
export function toast(payload) {
  globalThis.__themeCard.toasts.push(payload);
}
`;

const COMMUNITY_ACTIONS_STUB = `
export async function getCommunityDataForTheme(themeId) {
  globalThis.__themeCard.calls.push({ name: "getCommunityData", payload: themeId });
  return globalThis.__themeCard.communityData;
}
`;

const THEME_ACTIONS_STUB = `
export async function verifyMyTheme(themeId) {
  const mocks = globalThis.__themeCard;
  mocks.verifyCalls += 1;
  mocks.calls.push({ name: "verifyMyTheme", payload: themeId });
  return mocks.verifyResult;
}
`;

const LINK_STUB = `
import { createElement } from "react";
export default function Link({ href, target, children }) {
  return createElement("a", { href, target }, children);
}
`;

const THEME_PREVIEW_STUB = `
export function ThemePreview() { return null; }
`;

const TAG_SELECTOR_STUB = `
import { createElement } from "react";
export function TagSelector({ selectedTags, onTagsChange, disabled }) {
  const tag = "minimal";
  const toggle = () =>
    onTagsChange(
      selectedTags.includes(tag)
        ? selectedTags.filter((item) => item !== tag)
        : [...selectedTags, tag]
    );
  return createElement(
    "button",
    { type: "button", disabled, onClick: toggle },
    "选择标签"
  );
}
`;

const ATTRIBUTION_STUB = `
export const EMPTY_ATTRIBUTION = { sourceUrl: "", license: "unknown" };
export function AttributionFields() { return null; }
`;

const STUBS: Record<string, string> = {
  "@/hooks/themes": HOOKS_STUB,
  "@/store/editor-store": EDITOR_STORE_STUB,
  "@/components/ui/use-toast": TOAST_STUB,
  "@/actions/community-themes": COMMUNITY_ACTIONS_STUB,
  "@/actions/themes": THEME_ACTIONS_STUB,
  "next/link": LINK_STUB,
  "@/components/theme-preview": THEME_PREVIEW_STUB,
  "@/components/tag-selector": TAG_SELECTOR_STUB,
  "@/components/community/attribution-fields": ATTRIBUTION_STUB,
};

const STUB_URL_PREFIX = "test:theme-card:";

const GLOBAL_KEYS = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLButtonElement",
  "Element",
  "Node",
  "DocumentFragment",
  "Event",
  "CustomEvent",
  "MouseEvent",
  "KeyboardEvent",
  "FocusEvent",
  "InputEvent",
  "PointerEvent",
  "SVGElement",
  "NodeFilter",
  "MutationObserver",
  "DOMParser",
  "getComputedStyle",
  "localStorage",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

function defineGlobal(key: string, value: unknown) {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}

function installJsdom() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost:3000",
    pretendToBeVisual: true,
  });
  const win = dom.window as unknown as Record<string, unknown>;

  for (const key of GLOBAL_KEYS) {
    const value = win[key];
    if (value !== undefined) defineGlobal(key, value);
  }
  // navigator 在 Node 24 上是只读 getter，必须用 defineProperty 覆盖
  defineGlobal("navigator", win.navigator);

  win.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  });
  class ObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  win.ResizeObserver = ObserverMock;
  win.IntersectionObserver = ObserverMock;

  // Radix 在打开菜单/对话框时会调这几个指针捕获与滚动方法，jsdom 未实现
  const elementProto = (win.Element as { prototype: Record<string, unknown> }).prototype;
  elementProto.scrollIntoView = () => {};
  elementProto.hasPointerCapture = () => false;
  elementProto.setPointerCapture = () => {};
  elementProto.releasePointerCapture = () => {};
  if (!win.PointerEvent) win.PointerEvent = win.MouseEvent;

  globalRef.IS_REACT_ACT_ENVIRONMENT = true;
}

const theme: Theme = {
  id: "theme-1",
  userId: "user-1",
  name: "测试主题",
  styles: defaultThemeState.styles,
  createdAt: new Date("2026-12-01T00:00:00Z"),
  updatedAt: new Date("2026-12-01T00:00:00Z"),
};

const failingVerification: VerificationSummary = {
  ok: false,
  checks: [
    { id: "contrast", label: "对比度", ok: false, details: ["背景与前景对比度不足"] },
    { id: "rules", label: "规则", ok: true, details: ["令牌与规则一致"] },
    { id: "cjk", label: "CJK", ok: true, details: ["字体覆盖中文"] },
  ],
};

const passingVerification: VerificationSummary = {
  ok: true,
  checks: [
    { id: "contrast", label: "对比度", ok: true, details: ["所有配对都达标"] },
    { id: "rules", label: "规则", ok: true, details: ["令牌与规则一致"] },
    { id: "cjk", label: "CJK", ok: true, details: ["字体覆盖中文"] },
  ],
};

test("主题卡片：发布、取消发布、标签、删除、验证与快速应用", async (t) => {
  installJsdom();

  const hooks = moduleWithHooks.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier in STUBS) {
        return {
          url: STUB_URL_PREFIX + specifier,
          shortCircuit: true,
        };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith(STUB_URL_PREFIX)) {
        const source = STUBS[url.slice(STUB_URL_PREFIX.length)];
        if (source === undefined) throw new Error("未注册的打桩模块：" + url);
        return { format: "module", source, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });

  const { ThemeCard } = await import("../app/(zh)/settings/components/theme-card");
  const { cleanup, render, screen, waitFor, within } = await import("@testing-library/react");
  const userEvent = (await import("@testing-library/user-event")).default;

  t.after(() => {
    cleanup();
    hooks.deregister();
  });

  function setupMocks(overrides: Partial<CardMocks> = {}): CardMocks {
    const mocks: CardMocks = {
      calls: [],
      toasts: [],
      communityData: { tags: ["warm"] },
      verifyCalls: 0,
      verifyResult: { success: true, data: passingVerification },
      versions: [],
      ...overrides,
    };
    globalRef.__themeCard = mocks;
    return mocks;
  }

  function renderCard(isPublished = false) {
    // Radix 菜单/对话框是 Portal 到 body 的，且打开时会给 body 加
    // pointer-events: none。没有 jest 的 afterEach 自动清场，这里手动重置，
    // 否则上一个用例的遮罩会让下一个用例的点击被判为不可交互。
    cleanup();
    document.body.innerHTML = "";
    document.body.style.pointerEvents = "";
    document.body.style.overflow = "";
    document.body.removeAttribute("data-scroll-locked");
    return render(
      <ThemeCard theme={theme} isPublished={isPublished} verification={failingVerification} />
    );
  }

  async function openMenu(user: ReturnType<typeof userEvent.setup>) {
    const trigger = document.querySelector('[data-slot="dropdown-menu-trigger"]');
    assert.ok(trigger, "菜单触发器应存在");
    await user.click(trigger);
    return screen.findByRole("menu");
  }

  function callsNamed(mocks: CardMocks, name: string) {
    return mocks.calls.filter((call) => call.name === name);
  }

  await t.test("发布：菜单 → 对话框 → Publish 带上选中的标签与来源", async () => {
    const mocks = setupMocks();
    const user = userEvent.setup();
    renderCard(false);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /发布到社区/ }));
    const dialog = await screen.findByRole("dialog");

    await user.click(within(dialog).getByRole("button", { name: "选择标签" }));
    await user.click(within(dialog).getByRole("button", { name: "Publish" }));

    assert.deepEqual(callsNamed(mocks, "publish")[0]?.payload, {
      themeId: "theme-1",
      tags: ["minimal"],
      attribution: { sourceUrl: "", license: "unknown" },
    });
    await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
  });

  await t.test("已发布：取消发布直接提交主题 id，不弹对话框", async () => {
    const mocks = setupMocks();
    const user = userEvent.setup();
    renderCard(true);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /取消发布到社区/ }));

    assert.deepEqual(callsNamed(mocks, "unpublish")[0]?.payload, "theme-1");
    assert.equal(screen.queryByRole("dialog"), null);
  });

  await t.test("编辑标签：先读取现有标签，保存时整组回写", async () => {
    const mocks = setupMocks({ communityData: { tags: ["warm"] } });
    const user = userEvent.setup();
    renderCard(true);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /编辑标签/ }));
    const dialog = await screen.findByRole("dialog");

    // 先读后写：dialog 打开时选中的是库里已有的标签
    assert.deepEqual(callsNamed(mocks, "getCommunityData")[0]?.payload, "theme-1");
    await user.click(within(dialog).getByRole("button", { name: "保存标签" }));

    assert.deepEqual(callsNamed(mocks, "updateTags")[0]?.payload, {
      themeId: "theme-1",
      tags: ["warm"],
    });
    await waitFor(() => assert.equal(screen.queryByRole("dialog"), null));
  });

  await t.test("编辑标签：读不到现有标签时提示失败且不打开对话框", async () => {
    const mocks = setupMocks({ communityData: null });
    const user = userEvent.setup();
    renderCard(true);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /编辑标签/ }));

    await waitFor(() => assert.equal(mocks.toasts.length, 1));
    assert.deepEqual(mocks.toasts[0], {
      title: "读取标签失败",
      description: "暂时读不到现有标签，请稍后再试。",
      variant: "destructive",
    });
    assert.equal(screen.queryByRole("dialog"), null);
    assert.equal(callsNamed(mocks, "updateTags").length, 0);
  });

  await t.test("删除：确认框点 Delete 后才提交，成功即关闭", async () => {
    const mocks = setupMocks();
    const user = userEvent.setup();
    renderCard(false);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /删除主题/ }));

    const alert = await screen.findByRole("alertdialog");
    assert.match(alert.textContent ?? "", /确定要删除主题「测试主题」吗/);
    assert.equal(callsNamed(mocks, "deleteTheme").length, 0);

    await user.click(within(alert).getByRole("button", { name: "Delete" }));

    assert.deepEqual(callsNamed(mocks, "deleteTheme")[0]?.payload, "theme-1");
    await waitFor(() => assert.equal(screen.queryByRole("alertdialog"), null));
  });

  await t.test("提交验证：按返回的现算结果展示三项判定", async () => {
    const mocks = setupMocks();
    const user = userEvent.setup();
    renderCard(false);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /提交验证/ }));

    await waitFor(() => assert.equal(mocks.verifyCalls, 1));
    assert.equal(mocks.calls.find((call) => call.name === "verifyMyTheme")?.payload, "theme-1");
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => assert.match(dialog.textContent ?? "", /三项都通过/));
  });

  await t.test("快速应用：套用样式并切断当前预设后写检查点", async () => {
    const mocks = setupMocks();
    const user = userEvent.setup();
    renderCard(false);

    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: /快速应用/ }));

    const applied = callsNamed(mocks, "setThemeState")[0]?.payload as
      | { preset?: unknown; styles?: unknown }
      | undefined;
    assert.ok(applied);
    assert.equal(applied.preset, undefined);
    assert.equal(applied.styles, theme.styles);
    assert.equal(callsNamed(mocks, "saveThemeCheckpoint").length, 1);
  });
});
