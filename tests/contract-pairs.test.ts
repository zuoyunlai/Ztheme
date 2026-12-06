import assert from "node:assert/strict";
import test from "node:test";

import checks from "../data/preset-checks.json";

const data = checks as unknown as {
  pairs: [string, string, number][];
  pairTier?: Record<string, string>;
  apca?: { pairRoles?: Record<string, string> };
};

/**
 * 配对方向契约：`pairs` 一律是 `[foreground, background, min]`。
 *
 * APCA 对方向敏感（Lc 有正负），WCAG 对称所以主门禁发现不了方向写反；
 * 这条测试是唯一能在 CI 里挡住“背景在前、前景在后”混用的地方。
 */
test("pairs 全部声明为 [foreground, background, min]", () => {
  const foregroundFirst = (key: string) => key === "foreground" || key.endsWith("-foreground");
  for (const [first, second, min] of data.pairs) {
    assert.equal(typeof first, "string");
    assert.equal(typeof second, "string");
    assert.equal(Number.isFinite(min), true, `${first}/${second} 的 min 必须是有限数字`);
    assert.ok(
      foregroundFirst(first) || first === "primary",
      `${first}/${second} 的第一个元素必须是前景色（以 -foreground 结尾，或 primary/background 里的 primary）`
    );
  }
});

test("pairTier / apca.pairRoles 的键与 pairs 对齐", () => {
  const keys = new Set(data.pairs.map(([fg, bg]) => `${fg}/${bg}`));
  for (const key of Object.keys(data.pairTier ?? {})) {
    assert.ok(keys.has(key), `pairTier 含未声明的配对：${key}`);
  }
  for (const key of Object.keys(data.apca?.pairRoles ?? {})) {
    assert.ok(keys.has(key), `apca.pairRoles 含未声明的配对：${key}`);
  }
});
