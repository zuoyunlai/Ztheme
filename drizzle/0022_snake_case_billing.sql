ALTER TABLE "payment_order" RENAME COLUMN "userId" TO "user_id";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "amountCents" TO "amount_cents";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "tradeNo" TO "trade_no";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "paidAt" TO "paid_at";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "expiresAt" TO "expires_at";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "rawNotify" TO "raw_notify";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "refundCents" TO "refund_cents";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "refundOutRequestNo" TO "refund_out_request_no";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "refundRemainingDays" TO "refund_remaining_days";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "refundUsedDays" TO "refund_used_days";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "refundQuotedAt" TO "refund_quoted_at";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "refundedAt" TO "refunded_at";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "createdAt" TO "created_at";--> statement-breakpoint
ALTER TABLE "payment_order" RENAME COLUMN "updatedAt" TO "updated_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "createdAt" TO "created_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "modifiedAt" TO "modified_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "recurringInterval" TO "recurring_interval";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "currentPeriodStart" TO "current_period_start";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "currentPeriodEnd" TO "current_period_end";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "cancelAtPeriodEnd" TO "cancel_at_period_end";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "canceledAt" TO "canceled_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "startedAt" TO "started_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "endsAt" TO "ends_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "endedAt" TO "ended_at";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "customerId" TO "customer_id";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "productId" TO "product_id";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "discountId" TO "discount_id";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "checkoutId" TO "checkout_id";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "customerCancellationReason" TO "customer_cancellation_reason";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "customerCancellationComment" TO "customer_cancellation_comment";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "customFieldData" TO "custom_field_data";--> statement-breakpoint
ALTER TABLE "subscription" RENAME COLUMN "userId" TO "user_id";--> statement-breakpoint
ALTER TABLE "payment_order" DROP CONSTRAINT "payment_order_tradeNo_unique";--> statement-breakpoint
ALTER TABLE "payment_order" DROP CONSTRAINT "payment_order_userId_user_id_fk";
--> statement-breakpoint
ALTER TABLE "subscription" DROP CONSTRAINT "subscription_userId_user_id_fk";
--> statement-breakpoint
DROP INDEX "payment_order_user_idx";--> statement-breakpoint
DROP INDEX "subscription_user_idx";--> statement-breakpoint
ALTER TABLE "payment_order" ADD CONSTRAINT "payment_order_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_order_user_idx" ON "payment_order" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "subscription_user_idx" ON "subscription" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "payment_order" ADD CONSTRAINT "payment_order_trade_no_unique" UNIQUE("trade_no");