import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  BRIEF_MAX_CHARS,
  buildGenerationBrief,
  buildShortlist,
  presetRulesDigest,
} from "../lib/ai/shortlist";

const msg = (text: string) => [{ role: "user", parts: [{ type: "text", text }] }];
const matchCases = JSON.parse(readFileSync(join("data", "preset-match-cases.json"), "utf8")) as {
  cases: { id: string; prompt: string }[];
};

test("带候选的 brief 会把候选的雷区与圆角语义带进内层提示", () => {
  const brief = buildGenerationBrief(msg("为我的咖啡品牌做一套主题，温暖的棕色、奶油色背景"))!;
  assert.ok(brief.includes("## 参考起点"));
  assert.ok(brief.includes("### 候选 A"), brief.slice(0, 400));
  assert.ok(brief.includes("圆角语义：控件"), "缺少圆角语义");
  assert.ok(brief.includes("这套设计的雷区"), "缺少 advisory");
  assert.ok(brief.includes("## 必须满足的硬约束"));
});

test("无信号时仍然给硬约束，但不塞候选", () => {
  const brief = buildGenerationBrief(msg("帮我改一下配色"))!;
  assert.ok(brief.includes("## 必须满足的硬约束"));
  assert.ok(!brief.includes("参考起点"));
});

test("用户显式给颜色时让位：不给候选，但硬约束保留", () => {
  const brief = buildGenerationBrief(msg("把主色改成 #3b82f6，其余不动"))!;
  assert.ok(!brief.includes("参考起点"));
  assert.ok(brief.includes("## 必须满足的硬约束"));
});

test("brief 有体积上限（超了就退化为候选清单 + 固定约束）", () => {
  for (const c of matchCases.cases) {
    const brief = buildGenerationBrief(msg(c.prompt)) ?? "";
    assert.ok(brief.length <= BRIEF_MAX_CHARS, c.id + " 的 brief 长度 " + brief.length);
  }
});

test("候选摘要只取前 2 套、每套 advisory 至多 3 条", () => {
  const picked = buildShortlist(msg("数据分析看板，深色优先，图表多"), 3);
  assert.ok(picked.length >= 2);
  const digest = presetRulesDigest(picked);
  assert.ok(digest.includes("候选 A"));
  assert.ok(digest.includes("候选 B"));
  assert.ok(!digest.includes("候选 C"), "不应展开第三套");
  const perBlock = digest.split("### 候选 B")[0] ?? "";
  const semicolons = perBlock.split("；").length - 1;
  assert.ok(semicolons <= 3, "advisory 条目过多：" + semicolons);
});
