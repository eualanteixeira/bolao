ALTER TABLE participants ADD COLUMN public_name INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN paid_at INTEGER;
