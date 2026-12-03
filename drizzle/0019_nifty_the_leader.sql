ALTER TABLE "payment_order" DROP CONSTRAINT "payment_order_userId_user_id_fk";
--> statement-breakpoint
ALTER TABLE "payment_order" ALTER COLUMN "userId" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "theme_access_token" ADD COLUMN "expires_at" timestamp;--> statement-breakpoint
ALTER TABLE "payment_order" ADD CONSTRAINT "payment_order_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
-- 历史长期令牌没有到期时间：按创建时间 + 90 天回填，避免永久有效。
UPDATE "theme_access_token" SET "expires_at" = "created_at" + interval '90 days' WHERE "expires_at" IS NULL;
--> statement-breakpoint
-- 授权码改为哈希存储后，旧的明文行无法再兑换（10 分钟 TTL），直接清掉。
DELETE FROM "oauth_authorization_code";
