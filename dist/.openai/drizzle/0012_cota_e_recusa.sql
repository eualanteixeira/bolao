ALTER TABLE boloes ADD COLUMN quota INTEGER;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN rejected_at INTEGER;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN rejected_by TEXT;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN rejected_reason TEXT;
