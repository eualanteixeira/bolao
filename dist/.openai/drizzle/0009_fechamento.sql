CREATE TABLE purchases (id TEXT PRIMARY KEY, bolao_id TEXT NOT NULL REFERENCES boloes(id), description TEXT NOT NULL DEFAULT '', games TEXT NOT NULL DEFAULT '[]', amount INTEGER NOT NULL, receipt_key TEXT, receipt_name TEXT, receipt_type TEXT, shared INTEGER NOT NULL DEFAULT 0, removed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, created_by TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX purchases_bolao ON purchases(bolao_id);
--> statement-breakpoint
CREATE TABLE closings (id TEXT PRIMARY KEY, bolao_id TEXT NOT NULL REFERENCES boloes(id), version INTEGER NOT NULL, created INTEGER NOT NULL, created_by TEXT NOT NULL, snapshot TEXT NOT NULL, UNIQUE(bolao_id,version));
--> statement-breakpoint
ALTER TABLE plan_settings ADD COLUMN draft INTEGER NOT NULL DEFAULT 0;
