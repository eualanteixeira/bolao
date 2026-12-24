CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
ALTER TABLE boloes ADD COLUMN prize_estimate INTEGER;
--> statement-breakpoint
ALTER TABLE boloes ADD COLUMN prize_won INTEGER;
--> statement-breakpoint
ALTER TABLE boloes ADD COLUMN prize_won_at INTEGER;
--> statement-breakpoint
CREATE TABLE purchase_files (id TEXT PRIMARY KEY, purchase_id TEXT NOT NULL REFERENCES purchases(id), file_key TEXT NOT NULL, file_name TEXT NOT NULL, file_type TEXT, shared INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX purchase_files_purchase ON purchase_files(purchase_id);
--> statement-breakpoint
INSERT INTO purchase_files(id,purchase_id,file_key,file_name,file_type,shared,created) SELECT id,id,receipt_key,COALESCE(receipt_name,'comprovante'),receipt_type,shared,created FROM purchases WHERE receipt_key IS NOT NULL;
