ALTER TABLE participants ADD COLUMN submission_key TEXT;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN receipt_hash TEXT;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN attachment_type TEXT;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN received_amount INTEGER;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN pix_txid TEXT;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN confirmed_by TEXT;
--> statement-breakpoint
ALTER TABLE participants ADD COLUMN last_op TEXT;
--> statement-breakpoint
CREATE UNIQUE INDEX participants_submission ON participants(submission_key) WHERE submission_key IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX participants_txid ON participants(upper(pix_txid)) WHERE pix_txid IS NOT NULL;
--> statement-breakpoint
CREATE INDEX participants_receipt_hash ON participants(receipt_hash);
