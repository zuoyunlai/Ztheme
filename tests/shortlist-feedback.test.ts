import assert from "node:assert/strict";
import test from "node:test";

import {
  appendFeedback,
  buildFeedbackEntry,
  FEEDBACK_CAP,
  parseFeedback,
} from "../utils/ai/shortlist-feedback";

test("条目只存 slugs 与判定，不存 prompt 原文", () => {
  const e = buildFeedbackEntry({
    slugs: ["b", "a", "a"],
    verdict: "irrelevant",
    now: new Date("2026-11-28T05:00:00Z"),
  });
  assert.deepEqual(e, { at: "2026-11-28T05:00:00.000Z", verdict: "irrelevant", slugs: ["a", "b"] });
  assert.ok(!JSON.stringify(e).includes("prompt"));
});

test("同 slugs + 同判定不重复占位，只更新时间", () => {
  const first = buildFeedbackEntry({
    slugs: ["a"],
    verdict: "irrelevant",
    now: new Date("2026-11-27T00:00:00Z"),
  });
  const again = buildFeedbackEntry({
    slugs: ["a"],
    verdict: "irrelevant",
    now: new Date("2026-11-28T00:00:00Z"),
  });
  const list = appendFeedback([first], again);
  assert.equal(list.length, 1);
  assert.equal(list[0]!.at, "2026-11-28T00:00:00.000Z");
});

test("不同判定并存；超过上限裁掉最旧的", () => {
  const a = buildFeedbackEntry({
    slugs: ["a"],
    verdict: "irrelevant",
    now: new Date("2026-11-01T00:00:00Z"),
  });
  const b = buildFeedbackEntry({
    slugs: ["a"],
    verdict: "relevant",
    now: new Date("2026-11-02T00:00:00Z"),
  });
  assert.equal(appendFeedback([a], b).length, 2);

  let list = [] as ReturnType<typeof appendFeedback>;
  for (let i = 0; i < FEEDBACK_CAP + 3; i += 1) {
    list = appendFeedback(list, buildFeedbackEntry({ slugs: ["s" + i], verdict: "irrelevant" }));
  }
  assert.equal(list.length, FEEDBACK_CAP);
  assert.equal(list[list.length - 1]!.slugs[0]!, "s" + (FEEDBACK_CAP + 2));
});

test("坏数据当空处理，不让历史垃圾崩界面", () => {
  assert.deepEqual(parseFeedback(null), []);
  assert.deepEqual(parseFeedback("not json"), []);
  assert.deepEqual(parseFeedback('{"a":1}'), []);
  assert.deepEqual(parseFeedback('[{"at":"x","verdict":"nope","slugs":[]}]'), []);
  assert.equal(parseFeedback('[{"at":"x","verdict":"irrelevant","slugs":["a"]}]').length, 1);
});
