import assert from "node:assert/strict";
import test from "node:test";

import { buildPresetRegistryArtifacts } from "../utils/registry/preset-artifacts";
import { generateThemeRegistryFromPreset } from "../utils/registry/themes";
import { presetDisplayName } from "../utils/preset-names";

/**
 * registry 命名契约：
 * - shadcn registry item 的 name 一律用 slug（静态产物、汇总 registry.json、动态端点、导出脚本一致）；
 * - v0 payload 的 name 用展示名（中文主名优先）；
 * - 动态端点与静态生成器必须产出完全相同的 registry item / v0 payload。
 */
test("内置预设：registry item name 统一为 slug，动态与静态产物一致", async () => {
  const slug = "modern-minimal";
  const artifacts = buildPresetRegistryArtifacts(slug);

  assert.equal(artifacts.registryItem.name, slug);
  assert.equal(generateThemeRegistryFromPreset(slug).name, slug);
  assert.equal(artifacts.v0Payload.name, presetDisplayName(slug));
  assert.equal(artifacts.v0Payload.name, "留白");

  const registryRoute = (await import("../app/r/themes/[id]/route")) as {
    GET: (request: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  };
  const registryRes = await registryRoute.GET(new Request(`http://localhost/r/themes/${slug}`), {
    params: Promise.resolve({ id: slug }),
  });
  assert.equal(registryRes.status, 200);
  const registryBody = await registryRes.json();
  assert.equal(registryBody.name, slug);
  assert.deepEqual(registryBody, artifacts.registryItem);

  const v0Route = (await import("../app/r/v0/[id]/route")) as {
    GET: (request: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
  };
  const v0Res = await v0Route.GET(new Request(`http://localhost/r/v0/${slug}`), {
    params: Promise.resolve({ id: slug }),
  });
  assert.equal(v0Res.status, 200);
  const v0Body = await v0Res.json();
  assert.equal(v0Body.name, presetDisplayName(slug));
  assert.deepEqual(v0Body, artifacts.v0Payload);
});
