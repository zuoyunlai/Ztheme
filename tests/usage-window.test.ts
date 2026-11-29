import assert from "node:assert/strict";
import test from "node:test";

test("N 天统计窗口从 N-1 天前开始，包含今天共 N 个日桶", async () => {
  const { getDaysSinceEpoch, getUsageWindowStartDay } = await import("../lib/ai-usage-core");
  const today = getDaysSinceEpoch(0);

  assert.equal(getUsageWindowStartDay(1), today);

  for (const days of [7, 30]) {
    const start = getUsageWindowStartDay(days);
    assert.equal(start, today - (days - 1));
    assert.equal(today - start + 1, days, `${days} 天窗口不应多出第 ${days + 1} 个日桶`);
  }
});
