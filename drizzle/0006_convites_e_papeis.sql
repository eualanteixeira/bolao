ALTER TABLE boloes ADD COLUMN invite TEXT;
--> statement-breakpoint
ALTER TABLE boloes ADD COLUMN legacy_link INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE boloes ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE boloes ADD COLUMN closed_at INTEGER;
--> statement-breakpoint
UPDATE boloes SET invite=lower(hex(randomblob(16))) WHERE invite IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX boloes_invite ON boloes(invite);
--> statement-breakpoint
ALTER TABLE admins ADD COLUMN role TEXT NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE admins ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE admin_groups (admin_id TEXT NOT NULL REFERENCES admins(id), bolao_id TEXT NOT NULL REFERENCES boloes(id), PRIMARY KEY(admin_id,bolao_id));
