CREATE TABLE "webhook_dead_letter" (
	"id" text PRIMARY KEY NOT NULL,
	"event_id" text,
	"event_type" text NOT NULL,
	"payload" json NOT NULL,
	"error" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	"replayed_at" timestamp,
	CONSTRAINT "webhook_dead_letter_event_id_unique" UNIQUE("event_id")
);
