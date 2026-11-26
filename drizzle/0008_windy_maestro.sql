ALTER TABLE "user" ADD COLUMN "ai_requests_used" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- 老库不能把已有用量重置成 0，否则迁移后会重新获得一整轮免费额度。
UPDATE "user"
SET "ai_requests_used" = (
  SELECT count(*) FROM "ai_usage" WHERE "ai_usage"."user_id" = "user"."id"
);