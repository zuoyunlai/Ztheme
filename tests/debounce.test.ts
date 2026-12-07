import assert from "node:assert/strict";
import { test } from "node:test";
import { debounce } from "../utils/debounce";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("延迟后只执行一次，使用最后一次参数", async () => {
  const calls: string[] = [];
  const fn = debounce((value: string) => calls.push(value), 15);
  fn("a");
  fn("b");
  fn("c");
  assert.deepEqual(calls, []);
  await sleep(50);
  assert.deepEqual(calls, ["c"]);
});

test("相邻调用会重置计时，间隔大于延迟才触发", async () => {
  const calls: number[] = [];
  const fn = debounce((value: number) => calls.push(value), 20);
  fn(1);
  await sleep(30);
  fn(2);
  await sleep(5);
  assert.deepEqual(calls, [1]);
  await sleep(40);
  assert.deepEqual(calls, [1, 2]);
});

test("cancel 阻止尚未触发的调用", async () => {
  const calls: string[] = [];
  const fn = debounce((value: string) => calls.push(value), 15);
  fn("x");
  fn.cancel();
  await sleep(40);
  assert.deepEqual(calls, []);
});
