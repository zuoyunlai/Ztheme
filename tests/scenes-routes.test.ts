import assert from "node:assert/strict";
import test from "node:test";

import { GET } from "../app/r/scenes/[id]/route";

function getScene(id: string) {
  return GET(new Request(`http://localhost/r/scenes/${id}`), {
    params: Promise.resolve({ id }),
  });
}

test("marketing 同时提供 M2 契约摘要与 shadcn registry:block", async () => {
  const response = await getScene("marketing");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "public, max-age=3600");
  const body = (await response.json()) as {
    id: string;
    type: string;
    tokens: string[];
    contracts: string[];
    files: { target: string }[];
    cssVars: { light: Record<string, string> };
  };
  assert.equal(body.id, "marketing");
  assert.equal(body.type, "registry:block");
  assert.ok(body.tokens.includes("primary"));
  assert.ok(body.contracts.includes("S8 entry-reachable"));
  assert.ok(body.files.length > 0);
  assert.ok(body.files.every((file) => file.target.startsWith("components/ztheme/marketing/")));
  assert.ok(body.cssVars.light.background);
});

test("未开放分发的公开场景仍只返回契约摘要", async () => {
  const response = await getScene("cards");
  assert.equal(response.status, 200);
  const body = (await response.json()) as { id: string; type?: string; files?: unknown[] };
  assert.equal(body.id, "cards");
  assert.equal(body.type, undefined);
  assert.equal(body.files, undefined);
});

test("未知场景 404 且不缓存", async () => {
  const response = await getScene("not-a-scene");
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
