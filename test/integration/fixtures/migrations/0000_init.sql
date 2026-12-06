-- Issue #18 の確認用のテスト専用マイグレーション（本番には当てない）。
-- docs/schema.md §4.1・§4.2 の一部の列だけを持つ一時的なスキーマから、drizzle-kit 0.31.11 の generate で出力したものを、そのまま置いている。
-- 段階 3 で本物のマイグレーション（migrations/）ができたら、このフォルダは消す。
CREATE TABLE `cycles` (
	`id` integer PRIMARY KEY NOT NULL,
	`started_at` text NOT NULL,
	`debit_opening_balance` integer NOT NULL,
	`variable_budget` integer NOT NULL,
	`debit_change_count` integer DEFAULT 0 NOT NULL,
	`closed_at` text,
	CONSTRAINT "cycles_debit_opening_balance_check" CHECK("cycles"."debit_opening_balance" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cycles_one_open` ON `cycles` ((1)) WHERE "cycles"."closed_at" IS NULL;--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` integer PRIMARY KEY NOT NULL,
	`cycle_id` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`amount` integer NOT NULL,
	`payment_kind` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "expenses_amount_check" CHECK("expenses"."amount" >= 1),
	CONSTRAINT "expenses_payment_kind_check" CHECK("expenses"."payment_kind" IN ('debit','external'))
);
--> statement-breakpoint
CREATE INDEX `expenses_cycle_payment` ON `expenses` (`cycle_id`,`payment_kind`);