import assert from "node:assert/strict";
import test from "node:test";

import { defaultThemeState } from "../config/theme";
import {
  THEME_WRITE_MAX_BODY_BYTES,
  checkThemeContrastGate,
  readThemeWriteBody,
  readThemeWriteFields,
} from "../lib/theme-write-gate";

function req(body: string, headers: Record<string, string> = {}) {
  return new Request("http://localhost/api/v1/themes", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

test("请求体超限返回 body_too_large，非法 JSON 返回 invalid_json", async () => {
  const tooLarge = await readThemeWriteBody(
    req(JSON.stringify({ name: "x".repeat(THEME_WRITE_MAX_BODY_BYTES + 10) }))
  );
  assert.equal(tooLarge.ok, false);
  if (!tooLarge.ok) {
    assert.equal(tooLarge.response.status, 413);
    assert.equal((await tooLarge.response.json()).error, "body_too_large");
  }

  const invalid = await readThemeWriteBody(req("{不是 JSON"));
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.equal(invalid.response.status, 400);
    assert.equal((await invalid.response.json()).error, "invalid_json");
  }

  const ok = await readThemeWriteBody(req(JSON.stringify({ name: "ok" })));
  assert.equal(ok.ok, true);
});

test("请求体是 null / 数组 / 标量时按空对象处理，不抛 TypeError", async () => {
  for (const raw of ["null", "[]", "42", '"text"']) {
    const read = await readThemeWriteBody(req(raw));
    assert.equal(read.ok, true, raw + " 应当可读");
    if (read.ok) {
      assert.deepEqual(readThemeWriteFields(read.body), { name: undefined, styles: undefined });
    }
  }
});

test("字段归一化保留「空串」与「缺失」的区别", () => {
  // 空串：PATCH 只改名时会被值域校验拦下（invalid_theme），不能静默当成「没改名」
  assert.equal(readThemeWriteFields({ name: "   " }).name, "");
  assert.equal(readThemeWriteFields({}).name, undefined);
  assert.equal(readThemeWriteFields({ name: "  主题  " }).name, "主题");
  assert.equal(readThemeWriteFields({ styles: { light: {} } }).styles?.light !== undefined, true);
  assert.equal(readThemeWriteFields({ styles: "not-an-object" }).styles, undefined);
});

test("对比度闸门：不达标 / 零配对都拒写，达标放行", async () => {
  const bad = checkThemeContrastGate({
    ...defaultThemeState.styles,
    light: {
      ...defaultThemeState.styles.light,
      primary: "#cccccc",
      "primary-foreground": "#ffffff",
    },
  });
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.response.status, 422);
    const body = (await bad.response.json()) as { error: string; details: { fails: string[] } };
    assert.equal(body.error, "contrast_failed");
    assert.ok(body.details.fails.some((f) => f.includes("primary-foreground/primary")));
  }

  const good = checkThemeContrastGate(defaultThemeState.styles);
  assert.equal(good.ok, true);
  if (good.ok) assert.ok(good.contrast.judged.light > 0);

  // 零配对：没有任何可判定的配对时不能算通过
  const empty = checkThemeContrastGate({ light: {}, dark: {} } as never);
  assert.equal(empty.ok, false);
});
