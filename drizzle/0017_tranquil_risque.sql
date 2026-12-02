ALTER TABLE "payment_order" ADD COLUMN "refundCents" integer;--> statement-breakpoint
ALTER TABLE "payment_order" ADD COLUMN "refundOutRequestNo" text;--> statement-breakpoint
ALTER TABLE "payment_order" ADD COLUMN "refundedAt" timestamp;