CREATE TABLE "nowpay_consumption" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text,
	"buyerId" text NOT NULL,
	"productId" text NOT NULL,
	"feature" text NOT NULL,
	"modelId" text NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"consumed" integer,
	"remainingAfter" integer,
	"lastErrorCode" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"aiUsageId" text,
	"compensatedAt" timestamp,
	"confirmedAt" timestamp,
	"createdAt" timestamp NOT NULL,
	"updatedAt" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "nowpay_purchase" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text,
	"buyerId" text NOT NULL,
	"productId" text NOT NULL,
	"skuId" text,
	"status" text DEFAULT 'created' NOT NULL,
	"purchaseUrl" text,
	"purchaseQrCode" text,
	"expireAt" timestamp,
	"callbackUrl" text,
	"lastErrorCode" text,
	"createdAt" timestamp NOT NULL,
	"updatedAt" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nowpay_consumption" ADD CONSTRAINT "nowpay_consumption_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nowpay_purchase" ADD CONSTRAINT "nowpay_purchase_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "nowpay_consumption_user_idx" ON "nowpay_consumption" USING btree ("userId","status");--> statement-breakpoint
CREATE INDEX "nowpay_consumption_created_idx" ON "nowpay_consumption" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "nowpay_purchase_user_idx" ON "nowpay_purchase" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "nowpay_purchase_status_idx" ON "nowpay_purchase" USING btree ("status");