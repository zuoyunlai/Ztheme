import assert from "node:assert/strict";
import test from "node:test";

process.env.BETTER_AUTH_SECRET = "community-tags-test-secret-with-enough-length";

test("社区筛选的 tag 数量与单个长度受限", async () => {
  const { getCommunityThemes } = await import("../actions/community-themes");

  await assert.rejects(
    () =>
      getCommunityThemes(
        "popular",
        undefined,
        20,
        "all",
        Array.from({ length: 21 }, (_, index) => "tag-" + index)
      ),
    (error: unknown) => (error as Error)?.name === "ValidationError"
  );

  await assert.rejects(
    () => getCommunityThemes("popular", undefined, 20, "all", ["x".repeat(65)]),
    (error: unknown) => (error as Error)?.name === "ValidationError"
  );
});
