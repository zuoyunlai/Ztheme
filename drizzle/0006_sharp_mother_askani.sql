CREATE TABLE "theme_version" (
	"id" text PRIMARY KEY NOT NULL,
	"theme_id" text NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"styles" json NOT NULL,
	"created_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "theme_version" ADD CONSTRAINT "theme_version_theme_id_theme_id_fk" FOREIGN KEY ("theme_id") REFERENCES "public"."theme"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "theme_version_theme_idx" ON "theme_version" USING btree ("theme_id","version");