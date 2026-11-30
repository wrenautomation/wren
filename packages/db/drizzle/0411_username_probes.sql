CREATE TABLE "username_probes" (
	"id" serial NOT NULL,
	"kind" varchar(8) DEFAULT 'probe' NOT NULL,
	"username" varchar(200) NOT NULL,
	"why" text NOT NULL,
	"by" varchar(320) NOT NULL,
	"profile_id" integer,
	"person_id" integer,
	"maigret" varchar(16),
	"sites_hash" varchar(64) NOT NULL,
	"state" varchar(8) DEFAULT 'running' NOT NULL,
	"seconds" real,
	"results" jsonb,
	"links" jsonb,
	"error" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_at" timestamp with time zone,
	CONSTRAINT "pk_username_probes" PRIMARY KEY("id"),
	CONSTRAINT "ck_username_probes_kind" CHECK (("kind")::text = ANY ((ARRAY['probe'::character varying, 'canary'::character varying])::text[])),
	CONSTRAINT "ck_username_probes_state" CHECK (("state")::text = ANY ((ARRAY['running'::character varying, 'done'::character varying, 'failed'::character varying])::text[]))
);
--> statement-breakpoint
ALTER TABLE "username_probes" ADD CONSTRAINT "fk_username_probes_profile_id_profiles" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "username_probes" ADD CONSTRAINT "fk_username_probes_person_id_creator_people" FOREIGN KEY ("person_id") REFERENCES "public"."creator_people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_username_probes_username_at" ON "username_probes" USING btree ("username","at");--> statement-breakpoint
CREATE INDEX "ix_username_probes_kind_at" ON "username_probes" USING btree ("kind","at");--> statement-breakpoint
CREATE INDEX "ix_username_probes_profile_id" ON "username_probes" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "ix_username_probes_person_id" ON "username_probes" USING btree ("person_id");