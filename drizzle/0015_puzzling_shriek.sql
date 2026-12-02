CREATE INDEX "ai_usage_created_at_idx" ON "ai_usage" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "oauth_authorization_code_expires_at_idx" ON "oauth_authorization_code" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "oauth_token_expires_at_idx" ON "oauth_token" USING btree ("access_token_expires_at");