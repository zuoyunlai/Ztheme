import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatShortDate,
  formatTime,
} from "../utils/format-date";

// 用本地时间构造，避免测试机时区影响
const d = new Date(2025, 5, 12, 14, 5, 9);

test("默认长日期为中文格式", () => {
  assert.equal(formatDate(d), "2025年6月12日");
});

test("接受字符串与时间戳输入", () => {
  assert.equal(formatDate("2025-01-02T03:04:05"), "2025年1月2日");
  assert.equal(formatDate(new Date(2025, 0, 2).getTime()), "2025年1月2日");
});

test("自定义 Intl 选项生效", () => {
  assert.equal(formatDate(d, { year: "numeric" }), "2025年");
});

test("短日期与时间格式", () => {
  assert.equal(formatShortDate(d), "6月12日");
  assert.equal(formatTime(d), "14:05");
});

test("日期时间默认 24 小时制，可切换英文 locale", () => {
  assert.equal(formatDateTime(d), "2025/6/12 14:05:09");
  assert.equal(formatDateTime(d, { locale: "en-US" }), "6/12/2025, 14:05:09");
});

test("数字按中文分组", () => {
  assert.equal(formatNumber(1234567), "1,234,567");
  assert.equal(formatNumber(0), "0");
});
