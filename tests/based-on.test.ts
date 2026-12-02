import assert from "node:assert/strict";
import test from "node:test";

import { formatBasedOn } from "../utils/ai/based-on";

test("没有候选时返回 null（无信号或用户显式给颜色时不显示这行）", () => {
  assert.equal(formatBasedOn(undefined), null);
  assert.equal(formatBasedOn([]), null);
  assert.equal(formatBasedOn([{ slug: "a", label: "  " }]), null);
});

test("单个与多个候选都拼成中文顿号列表", () => {
  assert.equal(
    formatBasedOn([{ slug: "vintage-paper", label: "Vintage Paper" }]),
    "参考起点：Vintage Paper"
  );
  assert.equal(
    formatBasedOn([
      { slug: "solar-dusk", label: "Solar Dusk" },
      { slug: "mocha-mousse", label: "Mocha Mousse" },
    ]),
    "参考起点：Solar Dusk、Mocha Mousse"
  );
});

test("缺 label 的条目被跳过而不是显示 slug", () => {
  assert.equal(
    formatBasedOn([
      { slug: "no-label", label: "" },
      { slug: "ok", label: "OK" },
    ]),
    "参考起点：OK"
  );
});
