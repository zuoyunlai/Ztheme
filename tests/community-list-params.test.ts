import assert from "node:assert/strict";
import { test } from "node:test";

import {
  effectiveCommunityTimeRange,
  parseCommunityListParams,
} from "../lib/community-list-params";

test("社区列表参数使用默认值", () => {
  assert.deepEqual(parseCommunityListParams({}), {
    sort: "popular",
    filter: "all",
    tags: [],
    timeRange: "all",
  });
});

test("社区列表参数解析排序、筛选、标签与时间范围", () => {
  assert.deepEqual(
    parseCommunityListParams({
      sort: "newest",
      filter: "liked",
      tags: "warm,dark",
      t: "weekly",
    }),
    {
      sort: "newest",
      filter: "liked",
      tags: ["warm", "dark"],
      timeRange: "weekly",
    }
  );
});

test("非法参数回退到默认值", () => {
  assert.deepEqual(parseCommunityListParams({ sort: "bogus", filter: "nope", tags: "", t: "year" }), {
    sort: "popular",
    filter: "all",
    tags: [],
    timeRange: "all",
  });
});

test("非热门排序不使用时间范围", () => {
  assert.equal(effectiveCommunityTimeRange("newest", "weekly"), "all");
  assert.equal(effectiveCommunityTimeRange("popular", "weekly"), "weekly");
});
