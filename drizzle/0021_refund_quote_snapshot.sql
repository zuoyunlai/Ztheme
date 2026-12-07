ALTER TABLE "payment_order" ADD COLUMN "refundRemainingDays" integer;--> statement-breakpoint
ALTER TABLE "payment_order" ADD COLUMN "refundUsedDays" integer;--> statement-breakpoint
ALTER TABLE "payment_order" ADD COLUMN "refundQuotedAt" timestamp;