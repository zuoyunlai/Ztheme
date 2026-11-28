/**
 * 把 finding 上的 fix 区间落成文本，并打印可审阅的 patch。
 *
 * 所有可修命中都是「同一个 token 内的局部替换」，不会增删换行——因此 applyFixes
 * 之后行数与原文一一对应，diff 只需要逐行比较，不必引入 LCS。
 */

/**
 * 应用修复。区间按位置排序后先筛重叠（位置靠前的优先），再从后往前替换，
 * 这样前面区间的偏移不会被后面的长度变化挤走。
 */
export function applyFixes(text, fixes) {
  if (!Array.isArray(fixes) || fixes.length === 0) return text;

  const ordered = [...fixes]
    .filter((fix) => Number.isInteger(fix.start) && Number.isInteger(fix.end))
    .filter((fix) => fix.start >= 0 && fix.end >= fix.start)
    .sort((left, right) => left.start - right.start);

  const accepted = [];
  let end = -1;
  for (const fix of ordered) {
    if (fix.start < end) continue; // 与前一个已接受区间重叠：跳过，不制造坏代码
    accepted.push(fix);
    end = fix.end;
  }

  let output = text;
  for (let index = accepted.length - 1; index >= 0; index--) {
    const fix = accepted[index];
    output = output.slice(0, fix.start) + fix.text + output.slice(fix.end);
  }
  return output;
}

function splitLines(text) {
  const lines = text.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

const stripCr = (line) => (line.endsWith("\r") ? line.slice(0, -1) : line);

/**
 * 逐行 diff。`context` 是改动行上下文行数；相邻 hunk 自动合并。
 * 行数不变是 applyFixes 的保证，这里仍按两边的最大长度遍历，避免越界。
 */
export function diffLines(file, before, after, context = 3) {
  if (before === after) return "";

  const oldLines = splitLines(before);
  const newLines = splitLines(after);
  const total = Math.max(oldLines.length, newLines.length);

  const changed = [];
  for (let index = 0; index < total; index++) {
    if ((oldLines[index] ?? "") !== (newLines[index] ?? "")) changed.push(index);
  }
  if (changed.length === 0) return "";

  const hunks = [];
  for (const index of changed) {
    const start = Math.max(0, index - context);
    const end = Math.min(total - 1, index + context);
    const last = hunks[hunks.length - 1];
    if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
    else hunks.push({ start, end });
  }

  const output = ["--- a/" + file, "+++ b/" + file];
  for (const hunk of hunks) {
    const count = hunk.end - hunk.start + 1;
    output.push(
      "@@ -" + (hunk.start + 1) + "," + count + " +" + (hunk.start + 1) + "," + count + " @@"
    );
    for (let index = hunk.start; index <= hunk.end; index++) {
      const oldLine = oldLines[index] ?? "";
      const newLine = newLines[index] ?? "";
      if (oldLine === newLine) {
        output.push(" " + stripCr(oldLine));
      } else {
        output.push("-" + stripCr(oldLine));
        output.push("+" + stripCr(newLine));
      }
    }
  }
  return output.join("\n");
}
