import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { rankPresets, type PresetIndex } from "../utils/preset-match";

type Expect = {
  minCandidates?: number;
  top1Family?: string;
  top1FamilyIn?: string[];
  top1HueRange?: [number, number];
  top1Radius?: string;
  top1ChromaMax?: number;
  top1DarkLMax?: number;
  top1TagsInclude?: string;
  top3NoMonoSans?: boolean;
  top3MonoOrSharpMin?: number;
  expectNone?: boolean;
};

const index = JSON.parse(readFileSync(join("data", "preset-index.json"), "utf8")) as PresetIndex;
const cases = (
  JSON.parse(readFileSync(join("data", "preset-match-cases.json"), "utf8")) as {
    cases: { id: string; prompt: string; expect: Expect }[];
  }
).cases;

const bySlug = new Map(index.items.map((i) => [i.slug, i]));

test("真实 42 套上的检索：每个用例的候选都满足声明的属性", () => {
  const problems: string[] = [];
  for (const c of cases) {
    if (c.expect.expectNone) continue;
    const picked = rankPresets(c.prompt, index, 3);
    if (picked.length < (c.expect.minCandidates ?? 1)) {
      problems.push(c.id + "：只给到 " + picked.length + " 个候选");
      continue;
    }
    const top = bySlug.get(picked[0]!.slug)!;
    if (c.expect.top1Family && top.hue.family !== c.expect.top1Family) {
      problems.push(c.id + "：top1 " + top.slug + " 的族是 " + top.hue.family);
    }
    if (c.expect.top1FamilyIn && !c.expect.top1FamilyIn.includes(top.hue.family)) {
      problems.push(
        c.id +
          "：top1 " +
          top.slug +
          " 的族 " +
          top.hue.family +
          " 不在 " +
          c.expect.top1FamilyIn.join("/")
      );
    }
    if (c.expect.top1HueRange) {
      const [min, max] = c.expect.top1HueRange;
      if (!(top.hue.peak >= min && top.hue.peak <= max)) {
        problems.push(
          c.id + "：top1 " + top.slug + " 色相 " + top.hue.peak + " 不在 " + min + ".." + max
        );
      }
    }
    if (c.expect.top1Radius && top.radius !== c.expect.top1Radius) {
      problems.push(c.id + "：top1 " + top.slug + " 圆角档 " + top.radius);
    }
    if (c.expect.top1ChromaMax !== undefined && top.hue.chroma > c.expect.top1ChromaMax) {
      problems.push(
        c.id + "：top1 " + top.slug + " 色度 " + top.hue.chroma + " 超过 " + c.expect.top1ChromaMax
      );
    }
    if (c.expect.top1DarkLMax !== undefined && (top.surfaces.darkL ?? 1) > c.expect.top1DarkLMax) {
      problems.push(c.id + "：top1 " + top.slug + " 暗底 L " + top.surfaces.darkL);
    }
    if (c.expect.top1TagsInclude && !(top.tags ?? []).includes(c.expect.top1TagsInclude)) {
      problems.push(c.id + "：top1 " + top.slug + " 缺标签 " + c.expect.top1TagsInclude);
    }
    if (c.expect.top3NoMonoSans) {
      for (const p of picked) {
        const item = bySlug.get(p.slug)!;
        if (/mono|courier|code/i.test(item.fonts.sans))
          problems.push(c.id + "：候选 " + p.slug + " 用了等宽无衬线，但用户没要求");
      }
    }
    if (c.expect.top3MonoOrSharpMin !== undefined) {
      const n = picked.filter((p) => {
        const item = bySlug.get(p.slug)!;
        return (
          item.radius === "sharp" ||
          /mono|courier|code/i.test(item.fonts.sans + " " + item.fonts.serif)
        );
      }).length;
      if (n < c.expect.top3MonoOrSharpMin) problems.push(c.id + "：锐利/等宽候选只有 " + n + " 个");
    }
  }
  assert.equal(problems.length, 0, problems.join("\n"));
});

test("无信号时不给候选（避免为凑数而注入无关预设）", () => {
  const c = cases.find((x) => x.expect.expectNone)!;
  assert.deepEqual(rankPresets(c.prompt, index, 3), []);
});

test("入参顺序不影响结果（同一句 prompt 永远同一份候选）", () => {
  for (const c of cases) {
    const a = rankPresets(c.prompt, index, 3).map((x) => x.slug);
    const b = rankPresets(c.prompt, { ...index, items: [...index.items].reverse() }, 3).map(
      (x) => x.slug
    );
    assert.deepEqual(a, b, c.id);
  }
});
