CREATE TABLE `categories` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`default_payment_kind` text NOT NULL,
	`cycle_limit` integer,
	`counts_toward_daily_cap` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`archived_at` text,
	CONSTRAINT "categories_name_check" CHECK(length(trim("categories"."name")) > 0),
	CONSTRAINT "categories_default_payment_kind_check" CHECK("categories"."default_payment_kind" IN ('debit','external')),
	CONSTRAINT "categories_cycle_limit_check" CHECK("categories"."cycle_limit" IS NULL OR "categories"."cycle_limit" BETWEEN 0 AND 100000000),
	CONSTRAINT "categories_counts_toward_daily_cap_check" CHECK("categories"."counts_toward_daily_cap" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_unique` ON `categories` (`name`);--> statement-breakpoint
CREATE TABLE `cycles` (
	`id` integer PRIMARY KEY NOT NULL,
	`started_at` text NOT NULL,
	`debit_opening_balance` integer NOT NULL,
	`variable_budget` integer NOT NULL,
	`debit_change_count` integer DEFAULT 0 NOT NULL,
	`closed_at` text,
	CONSTRAINT "cycles_debit_opening_balance_check" CHECK("cycles"."debit_opening_balance" BETWEEN 0 AND 100000000),
	CONSTRAINT "cycles_variable_budget_check" CHECK("cycles"."variable_budget" BETWEEN 0 AND 100000000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cycles_one_open` ON `cycles` ((1)) WHERE "cycles"."closed_at" IS NULL;--> statement-breakpoint
CREATE TABLE `debit_top_ups` (
	`id` integer PRIMARY KEY NOT NULL,
	`cycle_id` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`amount` integer NOT NULL,
	`memo` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "debit_top_ups_amount_check" CHECK("debit_top_ups"."amount" BETWEEN 1 AND 100000000)
);
--> statement-breakpoint
CREATE INDEX `debit_top_ups_cycle` ON `debit_top_ups` (`cycle_id`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` integer PRIMARY KEY NOT NULL,
	`cycle_id` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`amount` integer NOT NULL,
	`category_id` integer NOT NULL,
	`payment_kind` text NOT NULL,
	`memo` text,
	`source` text NOT NULL,
	`client_request_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "expenses_amount_check" CHECK("expenses"."amount" BETWEEN 1 AND 100000000),
	CONSTRAINT "expenses_payment_kind_check" CHECK("expenses"."payment_kind" IN ('debit','external')),
	CONSTRAINT "expenses_source_check" CHECK("expenses"."source" IN ('web','shortcut'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_client_request_id_unique` ON `expenses` (`client_request_id`);--> statement-breakpoint
CREATE INDEX `expenses_cycle_payment` ON `expenses` (`cycle_id`,`payment_kind`);--> statement-breakpoint
CREATE INDEX `expenses_occurred_on` ON `expenses` (`occurred_on`);--> statement-breakpoint
CREATE INDEX `expenses_category` ON `expenses` (`category_id`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`default_salary` integer NOT NULL,
	`variable_budget` integer NOT NULL,
	`daily_cap_amount` integer,
	`payday` integer NOT NULL,
	`reminder_offset_days` integer NOT NULL,
	`push_enabled` integer NOT NULL,
	`external_payment_label` text NOT NULL,
	`shortcut_default_category_id` integer,
	`sweep_rule` text NOT NULL,
	`sweep_repay_label` text,
	`sweep_repay_fixed` integer,
	`sweep_repay_ratio_bp` integer,
	`category_revision` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`shortcut_default_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "settings_id_check" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_category_revision_check" CHECK("settings"."category_revision" >= 0),
	CONSTRAINT "settings_default_salary_check" CHECK("settings"."default_salary" BETWEEN 0 AND 100000000),
	CONSTRAINT "settings_variable_budget_check" CHECK("settings"."variable_budget" BETWEEN 0 AND 100000000),
	CONSTRAINT "settings_daily_cap_amount_check" CHECK("settings"."daily_cap_amount" IS NULL OR "settings"."daily_cap_amount" BETWEEN 0 AND 100000000),
	CONSTRAINT "settings_payday_check" CHECK("settings"."payday" BETWEEN 1 AND 31),
	CONSTRAINT "settings_reminder_offset_days_check" CHECK("settings"."reminder_offset_days" BETWEEN 0 AND 27),
	CONSTRAINT "settings_push_enabled_check" CHECK("settings"."push_enabled" IN (0,1)),
	CONSTRAINT "settings_external_payment_label_check" CHECK(length(trim("settings"."external_payment_label")) > 0),
	CONSTRAINT "settings_sweep_rule_check" CHECK("settings"."sweep_rule" IN ('savings_only','fixed','ratio')),
	CONSTRAINT "settings_sweep_repay_fixed_check" CHECK("settings"."sweep_repay_fixed" IS NULL OR "settings"."sweep_repay_fixed" BETWEEN 1 AND 100000000),
	CONSTRAINT "settings_sweep_repay_ratio_bp_check" CHECK("settings"."sweep_repay_ratio_bp" IS NULL OR "settings"."sweep_repay_ratio_bp" BETWEEN 0 AND 10000),
	CONSTRAINT "settings_sweep_rule_columns_check" CHECK(("settings"."sweep_rule" = 'savings_only' AND "settings"."sweep_repay_label" IS NULL AND "settings"."sweep_repay_fixed" IS NULL AND "settings"."sweep_repay_ratio_bp" IS NULL)
        OR ("settings"."sweep_rule" = 'fixed' AND "settings"."sweep_repay_label" IS NOT NULL AND length(trim("settings"."sweep_repay_label")) > 0 AND "settings"."sweep_repay_fixed" IS NOT NULL AND "settings"."sweep_repay_ratio_bp" IS NULL)
        OR ("settings"."sweep_rule" = 'ratio' AND "settings"."sweep_repay_label" IS NOT NULL AND length(trim("settings"."sweep_repay_label")) > 0 AND "settings"."sweep_repay_ratio_bp" IS NOT NULL AND "settings"."sweep_repay_fixed" IS NULL))
);
