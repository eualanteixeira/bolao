CREATE TABLE admins (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES admins(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE boloes (id TEXT PRIMARY KEY, name TEXT NOT NULL, branch TEXT NOT NULL DEFAULT '', sector TEXT NOT NULL DEFAULT '', deadline INTEGER NOT NULL, pix_key TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE participants (id TEXT PRIMARY KEY, bolao_id TEXT NOT NULL REFERENCES boloes(id), name TEXT NOT NULL, pix TEXT NOT NULL, amount INTEGER NOT NULL, numbers TEXT NOT NULL, attachment_key TEXT, attachment_name TEXT, paid INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX participants_bolao ON participants(bolao_id);
