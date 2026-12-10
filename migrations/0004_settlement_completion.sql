CREATE TABLE `settlement_transfers` (
	`id` integer PRIMARY KEY NOT NULL,
	`settlement_id` integer NOT NULL,
	`kind` text NOT NULL,
	`label` text,
	`amount` integer NOT NULL,
	`checked_at` text,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`settlement_id`) REFERENCES `settlements`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "settlement_transfers_kind_check" CHECK("settlement_transfers"."kind" IN ('debit_refill','debit_return','extra_repayment','savings','savings_withdrawal')),
	CONSTRAINT "settlement_transfers_label_check" CHECK(("settlement_transfers"."kind" = 'extra_repayment' AND "settlement_transfers"."label" IS NOT NULL AND length(trim("settlement_transfers"."label")) > 0) OR ("settlement_transfers"."kind" <> 'extra_repayment' AND "settlement_transfers"."label" IS NULL)),
	CONSTRAINT "settlement_transfers_amount_check" CHECK(typeof("settlement_transfers"."amount") = 'integer' AND "settlement_transfers"."amount" >= 1)
);
--> statement-breakpoint
CREATE INDEX `settlement_transfers_settlement` ON `settlement_transfers` (`settlement_id`);
--> statement-breakpoint
-- ステップ 3・4 の確認後に記録が変わったら、確定バッチ全体を戻す。
CREATE TRIGGER verify_settlement_completion
BEFORE UPDATE OF status ON settlements
WHEN NEW.status = 'completed' AND OLD.status = 'draft'
BEGIN
  SELECT RAISE(ABORT, 'settlement completion conflict')
  WHERE NEW.debit_balance_change_count IS NOT (
    SELECT debit_change_count FROM cycles WHERE id = NEW.cycle_id
  ) OR NEW.external_recorded_total IS NOT (
    SELECT COALESCE(SUM(amount), 0) FROM expenses
    WHERE cycle_id = NEW.cycle_id AND payment_kind = 'external'
  );
END;
