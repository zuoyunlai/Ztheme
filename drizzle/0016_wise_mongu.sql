CREATE TABLE "ai_feature_quota" (
	"user_id" text NOT NULL,
	"feature" text NOT NULL,
	"used" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "ai_feature_quota_user_id_feature_pk" PRIMARY KEY("user_id","feature")
);
--> statement-breakpoint
ALTER TABLE "ai_usage" ADD COLUMN "feature" text;--> statement-breakpoint
ALTER TABLE "ai_feature_quota" ADD CONSTRAINT "ai_feature_quota_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_feature_quota_user_idx" ON "ai_feature_quota" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ai_usage_feature_idx" ON "ai_usage" USING btree ("user_id","feature");