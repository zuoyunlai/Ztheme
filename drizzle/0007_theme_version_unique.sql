-- 老库若已存在同号版本，先只保留每组里最新的一条，否则唯一索引建不起来
DELETE FROM "theme_version" a USING "theme_version" b
WHERE a."theme_id" = b."theme_id" AND a."version" = b."version" AND a."created_at" < b."created_at";--> statement-breakpoint
DROP INDEX "theme_version_theme_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "theme_version_theme_idx" ON "theme_version" USING btree ("theme_id","version");