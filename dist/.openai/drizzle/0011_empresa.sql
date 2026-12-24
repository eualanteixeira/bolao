ALTER TABLE boloes ADD COLUMN company INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN branch TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN sector TEXT NOT NULL DEFAULT '';
