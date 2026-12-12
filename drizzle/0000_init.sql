CREATE TABLE "mines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"gx" integer NOT NULL,
	"gy" integer NOT NULL,
	"level" integer DEFAULT 0 NOT NULL,
	"completed_runs" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"run_amount" integer,
	"run_start" timestamp with time zone,
	"run_end" timestamp with time zone,
	"run_seed" integer,
	"run_level" integer,
	CONSTRAINT "mines_user_tile_unique" UNIQUE("user_id","gx","gy"),
	CONSTRAINT "mines_level_range" CHECK ("mines"."level" >= 0 AND "mines"."level" <= 10)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"nickname" text NOT NULL,
	"password_hash" text NOT NULL,
	"crystals" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_crystals_non_negative" CHECK ("users"."crystals" >= 0)
);
--> statement-breakpoint
ALTER TABLE "mines" ADD CONSTRAINT "mines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mines_user_idx" ON "mines" USING btree ("user_id");