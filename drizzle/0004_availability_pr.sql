CREATE TABLE "availability" (
	"kind" text NOT NULL,
	"item_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"status" text NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_kind_item_id_user_id_purpose_pk" PRIMARY KEY("kind","item_id","user_id","purpose")
);
--> statement-breakpoint
CREATE TABLE "school_interactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"school_id" uuid NOT NULL,
	"kind" text DEFAULT 'note' NOT NULL,
	"summary" text NOT NULL,
	"date" date NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "stage" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "owner_id" uuid;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "next_follow_up" date;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "expected_students" integer;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "expected_value" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "lost_reason" text;--> statement-breakpoint
ALTER TABLE "availability" ADD CONSTRAINT "availability_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_interactions" ADD CONSTRAINT "school_interactions_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_interactions" ADD CONSTRAINT "school_interactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_item_idx" ON "availability" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "school_interactions_school_idx" ON "school_interactions" USING btree ("school_id");--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Existing prospect schools start in the pipeline as leads
UPDATE "schools" SET "stage" = 'lead' WHERE "status" = 'prospect' AND "stage" IS NULL;--> statement-breakpoint
UPDATE "schools" SET "stage" = 'won' WHERE "status" IN ('active', 'paused', 'ended') AND "stage" IS NULL;
