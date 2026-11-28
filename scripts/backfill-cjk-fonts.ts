#!/usr/bin/env node
/**
 * 给已保存的主题回填中文回退（一次性迁移，2026-11-28）。
 *
 * 用法：
 *   npm run backfill:cjk            # 只预览，不写库
 *   npm run backfill:cjk -- --write # 真正写回
 *
 * 只改 theme.styles 里的 font-sans / font-serif，不碰颜色、圆角与其他令牌。
 * **必须先停掉 dev server**：PGlite 是单进程嵌入式库，两个进程同时打开同一目录
 * 会互相破坏。
 *
 * 日文/韩文字体栈与缺字体令牌的主题不自动改（见 scripts/lib/cjk-backfill.ts 的说明），
 * 会在输出里标成「需人工处理」。theme_version 的历史快照不会被改写。
 */
import { PGlite } from "@electric-sql/pglite";

import { planCjkBackfill } from "./lib/cjk-backfill";

const write = process.argv.includes("--write");
const url = process.env.DATABASE_URL ?? "pglite:./.pglite";

if (!url.startsWith("pglite:")) {
  console.error("[backfill:cjk] 只支持本地 pglite 数据库（当前 DATABASE_URL 不是 pglite: 开头）");
  process.exit(2);
}

const dir = url.slice("pglite:".length) || "./.pglite";

async function main() {
  const db = new PGlite(dir);
  try {
    const res = await db.query<{ id: string; name: string; styles: unknown }>(
      "select id, name, styles from theme order by name"
    );

    let changedThemes = 0;
    let skippedThemes = 0;

    for (const row of res.rows) {
      const styles =
        typeof row.styles === "string"
          ? JSON.parse(row.styles)
          : (row.styles as Record<string, unknown>);
      const plan = planCjkBackfill(styles as never);

      if (plan.changed) {
        changedThemes += 1;
        console.log("→ " + row.name + "：将补中文回退");
        if (write) {
          await db.query("update theme set styles = $1, updated_at = now() where id = $2", [
            JSON.stringify(plan.styles),
            row.id,
          ]);
        }
      } else if (plan.skipped.length > 0) {
        skippedThemes += 1;
        console.log("! " + row.name + "：" + plan.skipped.join("；"));
      } else {
        console.log("✓ " + row.name + "：已合格，不用改");
      }
    }

    console.log(
      "[backfill:cjk] 共 " +
        res.rows.length +
        " 套：" +
        (write ? "已写回 " : "将改 ") +
        changedThemes +
        " 套，需人工 " +
        skippedThemes +
        " 套"
    );
    if (!write && changedThemes > 0) {
      console.log("[backfill:cjk] 这是预览。确认后加 --write 真正写库（先停 dev server）。");
    }
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(
    "[backfill:cjk] 失败：" +
      String((error as Error)?.message ?? error) +
      "\n（如果 dev server 还开着，先停掉再跑。）"
  );
  process.exit(2);
});
