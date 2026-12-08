import assert from "node:assert/strict";
import test from "node:test";

import { defaultPresets } from "../utils/theme-presets";
import { loadScenesConfig } from "../utils/scenes";

/**
 * agent 入口读端的契约：
 * - /llms-full.txt：全量令牌文本，亮暗分节，地址只信 SITE_URL；
 * - /r/themes/index.json：轻量索引（不重复 jsonUrl/rulesUrl），base 归一到 SITE_URL；
 * - /r/scenes：只返回公开场景，且不含源码路径（include）与内部可见性字段。
 *
 * 三条都无会话依赖；重点验证「对外地址不信任请求 Host」与公开/内部边界。
 */

const SITE = "https://ztheme.example";
const PRESET_SLUGS = Object.keys(defaultPresets).sort();

test("agent 入口：llms-full、主题索引与场景清单", async (t) => {
  const savedSite = process.env.NEXT_PUBLIC_SITE_URL;
  const savedBase = process.env.BASE_URL;
  // 带尾斜杠，验证两个入口都会归一
  process.env.NEXT_PUBLIC_SITE_URL = `${SITE}/`;
  delete process.env.BASE_URL;

  t.after(() => {
    if (savedSite === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = savedSite;
    if (savedBase === undefined) delete process.env.BASE_URL;
    else process.env.BASE_URL = savedBase;
  });

  const llms = await import("../app/llms-full.txt/route");
  const indexRoute = await import("../app/r/themes/index.json/route");
  const scenesRoute = await import("../app/r/scenes/route");

  // 1. llms-full.txt
  const llmsResponse = await llms.GET();
  assert.equal(llmsResponse.status, 200);
  assert.match(llmsResponse.headers.get("content-type") ?? "", /text\/plain;\s*charset=utf-8/);
  assert.equal(llmsResponse.headers.get("cache-control"), "public, max-age=3600");

  const llmsBody = await llmsResponse.text();
  assert.ok(llmsBody.startsWith("# Ztheme 全量主题令牌"));
  assert.ok(llmsBody.includes(`> ${PRESET_SLUGS.length} 套主题的亮暗令牌`));
  assert.ok(llmsBody.includes("### light"));
  assert.ok(llmsBody.includes("### dark"));
  for (const slug of PRESET_SLUGS) {
    assert.ok(llmsBody.includes(`json: ${SITE}/r/themes/${slug}`), `缺少主题 ${slug} 的地址`);
  }
  assert.ok(!llmsBody.includes(`${SITE}//`), "尾斜杠未归一");
  assert.ok(!llmsBody.includes("localhost"), "对外地址不应回落到默认本地地址");

  // 2. /r/themes/index.json（请求 Host 是诱饵）
  const indexResponse = await indexRoute.GET(
    new Request("http://evil.example/r/themes/index.json")
  );
  assert.equal(indexResponse.status, 200);
  assert.equal(indexResponse.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(indexResponse.headers.get("cache-control"), "public, max-age=3600");

  type IndexItem = {
    slug: string;
    label: string;
    intent: string;
    primary: string;
    verified: unknown;
    license: string;
  };
  const index = (await indexResponse.json()) as {
    base: string;
    count: number;
    items: IndexItem[];
  };
  assert.equal(index.base, SITE);
  assert.equal(index.count, PRESET_SLUGS.length);
  assert.deepEqual(
    index.items.map((item) => item.slug),
    PRESET_SLUGS
  );
  for (const item of index.items) {
    assert.equal(typeof item.label, "string");
    assert.equal(typeof item.primary, "string");
    assert.equal(typeof item.license, "string");
    assert.notEqual(item.verified, undefined);
  }
  const indexText = JSON.stringify(index);
  assert.ok(!indexText.includes("evil.example"), "base 不得跟随请求 Host");
  assert.ok(!indexText.includes("jsonUrl"), "轻量索引不重复给出 jsonUrl");

  // 3. /r/scenes：只暴露公开场景
  const { config } = loadScenesConfig();
  const publicScenes = config.scenes.filter(
    (scene) => (scene.visibility ?? "public") === "public"
  );
  assert.ok(publicScenes.length > 0, "场景清单不应为空");

  const scenesResponse = await scenesRoute.GET();
  assert.equal(scenesResponse.status, 200);
  assert.equal(scenesResponse.headers.get("cache-control"), "public, max-age=3600");
  assert.equal(scenesResponse.headers.get("x-content-type-options"), "nosniff");

  const scenesBody = (await scenesResponse.json()) as {
    version: unknown;
    scenes: Array<Record<string, unknown>>;
  };
  assert.deepEqual(scenesBody.version, config.version);
  assert.deepEqual(
    scenesBody.scenes.map((scene) => scene.id),
    publicScenes.map((scene) => scene.id)
  );
  for (const scene of scenesBody.scenes) {
    assert.equal(scene.preview, `${SITE}/editor/theme?p=${String(scene.id)}`);
    assert.equal(scene.note, "静态自检：只证明正确写法出现过，不证明渲染结果");
    assert.ok(!("include" in scene), "公开场景不应带出源码 include 列表");
    assert.ok(!("visibility" in scene), "公开场景不应带出内部可见性字段");
  }
  assert.ok(!JSON.stringify(scenesBody).includes("localhost"));
});
