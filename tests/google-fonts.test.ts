import assert from "node:assert/strict";
import { test } from "node:test";

import { GOOGLE_FONTS_API_URL, fetchGoogleFonts, loadGoogleFont } from "../utils/fonts/google-fonts";

test("缺少 API key 时直接抛错，不发请求", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", () => {
    throw new Error("不应发起网络请求");
  });
  t.mock.method(console, "error", () => {});

  await assert.rejects(() => fetchGoogleFonts(undefined), /需要 Google Fonts API key/);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("正常响应转换为 FontInfo，并按 wght 变体判定 variable", async (t) => {
  let requestedUrl = "";
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request) => {
    requestedUrl = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          { family: "Inter Tight", category: "sans-serif", variants: ["400", "wght@700"] },
          { family: "Static Sans", category: "sans-serif", variants: ["400", "700"] },
        ],
      }),
    } as Response;
  });

  const fonts = await fetchGoogleFonts("test-key");

  assert.equal(requestedUrl, `${GOOGLE_FONTS_API_URL}?key=test-key`);
  assert.deepEqual(fonts, [
    { family: "Inter Tight", category: "sans-serif", variants: ["400", "wght@700"], variable: true },
    { family: "Static Sans", category: "sans-serif", variants: ["400", "700"], variable: false },
  ]);
});

test("非 2xx 响应抛错并带上状态码", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 503 }) as Response);

  await assert.rejects(() => fetchGoogleFonts("test-key"), /Google Fonts API error: 503/);
});

test("服务端（无 document）调用 loadGoogleFont 是空操作", () => {
  assert.doesNotThrow(() => loadGoogleFont("Inter"));
});
