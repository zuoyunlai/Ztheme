import assert from "node:assert/strict";
import test from "node:test";

import { applyFixes, diffLines } from "../cli/fix.mjs";

test("按偏移倒序应用：先改后面的，不会让前面的区间错位", () => {
  const text = "const a = 1; // x\nconst b = 2; // y\n";
  const out = applyFixes(text, [
    { start: 0, end: 12, text: "const a = 999;" },
    { start: 18, end: 30, text: "const b = 8;" },
  ]);
  assert.equal(out, "const a = 999; // x\nconst b = 8; // y\n");
});

test("区间重叠时跳过后者，不产生坏代码", () => {
  const text = "abcdefghijklmnop";
  const out = applyFixes(text, [
    { start: 0, end: 10, text: "X" },
    { start: 5, end: 15, text: "Y" },
  ]);
  assert.equal(out, "Xklmnop");
});

test("没有 fix 时原样返回", () => {
  const text = "unchanged\n";
  assert.equal(applyFixes(text, []), text);
});

test("diff 带文件头、hunk 头与上下文", () => {
  const before = "a\nb\nc\nd\ne\nf\ng\n";
  const after = "a\nb\nC\nd\ne\nf\ng\n";
  const diff = diffLines("app/page.tsx", before, after);
  assert.equal(
    diff,
    [
      "--- a/app/page.tsx",
      "+++ b/app/page.tsx",
      "@@ -1,6 +1,6 @@",
      " a",
      " b",
      "-c",
      "+C",
      " d",
      " e",
      " f",
    ].join("\n")
  );
});

test("相邻改动合并成一个 hunk；没有改动返回空串", () => {
  const before = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\n14\n15\n";
  const after = "1\nX\n3\n4\nY\n6\n7\n8\n9\n10\n11\n12\n13\n14\n15\n";
  const diff = diffLines("f.ts", before, after, 1);
  assert.equal(diff.split("\n").filter((line) => line.startsWith("@@")).length, 1);
  assert.ok(diff.includes("-2") && diff.includes("+X"));
  assert.ok(diff.includes("-5") && diff.includes("+Y"));

  assert.equal(diffLines("f.ts", before, before), "");
});

test("相隔很远的改动拆成两个 hunk", () => {
  const before = "1\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\n14\n15\n";
  const after = "1\nX\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n13\n14\nY\n";
  const diff = diffLines("f.ts", before, after, 1);
  assert.equal(diff.split("\n").filter((line) => line.startsWith("@@")).length, 2);
});

test("CRLF 文本的 diff 不把 \\r 打进输出", () => {
  const before = "a\r\nb\r\nc\r\n";
  const after = "a\r\nB\r\nc\r\n";
  const diff = diffLines("f.ts", before, after);
  assert.ok(!diff.includes("\r"), JSON.stringify(diff));
  assert.ok(diff.includes("-b") && diff.includes("+B"));
});
