CREATE TABLE "payment_order" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"provider" text DEFAULT 'alipay' NOT NULL,
	"plan" text DEFAULT 'pro' NOT NULL,
	"days" integer NOT NULL,
	"amountCents" integer NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"tradeNo" text,
	"paidAt" timestamp,
	"expiresAt" timestamp NOT NULL,
	"rawNotify" text,
	"createdAt" timestamp NOT NULL,
	"updatedAt" timestamp NOT NULL,
	CONSTRAINT "payment_order_tradeNo_unique" UNIQUE("tradeNo")
);
--> statement-breakpoint
ALTER TABLE "payment_order" ADD CONSTRAINT "payment_order_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_order_user_idx" ON "payment_order" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "payment_order_status_idx" ON "payment_order" USING btree ("status");