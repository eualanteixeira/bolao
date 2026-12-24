CREATE TABLE game_plans (bolao_id TEXT NOT NULL REFERENCES boloes(id), numbers_count INTEGER NOT NULL, quantity INTEGER NOT NULL, PRIMARY KEY(bolao_id,numbers_count));
--> statement-breakpoint
CREATE TABLE plan_settings (bolao_id TEXT PRIMARY KEY REFERENCES boloes(id), price INTEGER NOT NULL, budget INTEGER NOT NULL);
