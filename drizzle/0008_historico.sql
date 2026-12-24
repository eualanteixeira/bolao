CREATE TABLE audit_log (id TEXT PRIMARY KEY, at INTEGER NOT NULL, admin_id TEXT, admin_name TEXT NOT NULL, bolao_id TEXT, target_id TEXT, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE INDEX audit_log_at ON audit_log(at);
