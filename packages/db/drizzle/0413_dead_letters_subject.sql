ALTER TABLE "dead_letters" ADD COLUMN "kind" varchar(12) DEFAULT 'invocation' NOT NULL;--> statement-breakpoint
ALTER TABLE "dead_letters" ADD COLUMN "service" varchar(200);--> statement-breakpoint
ALTER TABLE "dead_letters" ADD COLUMN "subject" text;--> statement-breakpoint
ALTER TABLE "dead_letters" ADD COLUMN "fingerprint" text;--> statement-breakpoint
ALTER TABLE "dead_letters" ADD CONSTRAINT "ck_dead_letters_kind" CHECK (("kind")::text = ANY ((ARRAY['invocation'::character varying, 'subject'::character varying])::text[]));