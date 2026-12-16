CREATE TABLE `budget_boxes` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`sort_order` integer NOT NULL,
	CONSTRAINT "budget_boxes_name_check" CHECK(length(CAST(trim("budget_boxes"."name") AS BLOB)) > 0),
	CONSTRAINT "budget_boxes_kind_check" CHECK("budget_boxes"."kind" IN ('weekday','period')),
	CONSTRAINT "budget_boxes_amount_check" CHECK(typeof("budget_boxes"."amount") = 'integer' AND "budget_boxes"."amount" BETWEEN 0 AND 100000000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `budget_boxes_name_unique` ON `budget_boxes` (`name`);--> statement-breakpoint
CREATE TABLE `cards` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	`archived_at` text,
	CONSTRAINT "cards_name_check" CHECK(length(CAST(trim("cards"."name") AS BLOB)) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cards_name_unique` ON `cards` (`name`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`budget_box_id` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`archived_at` text,
	FOREIGN KEY (`budget_box_id`) REFERENCES `budget_boxes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "categories_name_check" CHECK(length(CAST(trim("categories"."name") AS BLOB)) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_unique` ON `categories` (`name`);--> statement-breakpoint
CREATE INDEX `categories_budget_box` ON `categories` (`budget_box_id`);--> statement-breakpoint
CREATE TABLE `cycle_budget_boxes` (
	`cycle_id` integer NOT NULL,
	`budget_box_id` integer NOT NULL,
	`kind` text NOT NULL,
	`daily_amount` integer,
	`cycle_amount` integer NOT NULL,
	PRIMARY KEY(`cycle_id`, `budget_box_id`),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`budget_box_id`) REFERENCES `budget_boxes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "cycle_budget_boxes_kind_check" CHECK("cycle_budget_boxes"."kind" IN ('weekday','period')),
	CONSTRAINT "cycle_budget_boxes_daily_amount_check" CHECK("cycle_budget_boxes"."daily_amount" IS NULL OR (typeof("cycle_budget_boxes"."daily_amount") = 'integer' AND "cycle_budget_boxes"."daily_amount" BETWEEN 0 AND 100000000)),
	CONSTRAINT "cycle_budget_boxes_cycle_amount_check" CHECK(typeof("cycle_budget_boxes"."cycle_amount") = 'integer' AND "cycle_budget_boxes"."cycle_amount" >= 0),
	CONSTRAINT "cycle_budget_boxes_kind_columns_check" CHECK(("cycle_budget_boxes"."kind" = 'weekday' AND "cycle_budget_boxes"."daily_amount" IS NOT NULL) OR ("cycle_budget_boxes"."kind" = 'period' AND "cycle_budget_boxes"."daily_amount" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `cycle_budget_boxes_budget_box` ON `cycle_budget_boxes` (`budget_box_id`);--> statement-breakpoint
CREATE TABLE `cycles` (
	`id` integer PRIMARY KEY NOT NULL,
	`started_at` text NOT NULL,
	`opening_net_balance` integer NOT NULL,
	`expense_change_count` integer DEFAULT 0 NOT NULL,
	`closed_at` text,
	`reflection_started` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "cycles_opening_net_balance_check" CHECK(typeof("cycles"."opening_net_balance") = 'integer'),
	CONSTRAINT "cycles_expense_change_count_check" CHECK(typeof("cycles"."expense_change_count") = 'integer' AND "cycles"."expense_change_count" >= 0),
	CONSTRAINT "cycles_reflection_started_check" CHECK("cycles"."reflection_started" IN (0,1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cycles_single_open` ON `cycles` ((1)) WHERE "cycles"."closed_at" IS NULL;--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` integer PRIMARY KEY NOT NULL,
	`cycle_id` integer NOT NULL,
	`occurred_on` text NOT NULL,
	`amount` integer NOT NULL,
	`points_used` integer DEFAULT 0 NOT NULL,
	`category_id` integer NOT NULL,
	`memo` text,
	`source` text NOT NULL,
	`client_request_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "expenses_amount_check" CHECK(typeof("expenses"."amount") = 'integer' AND "expenses"."amount" BETWEEN 0 AND 100000000),
	CONSTRAINT "expenses_points_used_check" CHECK(typeof("expenses"."points_used") = 'integer' AND "expenses"."points_used" BETWEEN 0 AND 100000000),
	CONSTRAINT "expenses_spent_check" CHECK("expenses"."amount" + "expenses"."points_used" >= 1),
	CONSTRAINT "expenses_source_check" CHECK("expenses"."source" IN ('web','shortcut'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_client_request_id_unique` ON `expenses` (`client_request_id`);--> statement-breakpoint
CREATE INDEX `expenses_cycle_category` ON `expenses` (`cycle_id`,`category_id`);--> statement-breakpoint
CREATE INDEX `expenses_occurred_on` ON `expenses` (`occurred_on`);--> statement-breakpoint
CREATE INDEX `expenses_category` ON `expenses` (`category_id`);--> statement-breakpoint
CREATE TABLE `push_subscriptions` (
	`id` integer PRIMARY KEY NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE TABLE `recurring_costs` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`cost_group` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer,
	`renewal_month` integer,
	`charge_day` integer NOT NULL,
	`sort_order` integer NOT NULL,
	`archived_at` text,
	CONSTRAINT "recurring_costs_name_check" CHECK(length(CAST(trim("recurring_costs"."name") AS BLOB)) > 0),
	CONSTRAINT "recurring_costs_group_check" CHECK("recurring_costs"."cost_group" IN ('living','subscription','debt_minimum','other')),
	CONSTRAINT "recurring_costs_kind_check" CHECK("recurring_costs"."kind" IN ('fixed','annual_reserve','variable','occasional')),
	CONSTRAINT "recurring_costs_amount_check" CHECK("recurring_costs"."amount" IS NULL OR (typeof("recurring_costs"."amount") = 'integer' AND "recurring_costs"."amount" BETWEEN 0 AND 100000000)),
	CONSTRAINT "recurring_costs_renewal_month_check" CHECK("recurring_costs"."renewal_month" IS NULL OR (typeof("recurring_costs"."renewal_month") = 'integer' AND "recurring_costs"."renewal_month" BETWEEN 1 AND 12)),
	CONSTRAINT "recurring_costs_charge_day_check" CHECK(typeof("recurring_costs"."charge_day") = 'integer' AND "recurring_costs"."charge_day" BETWEEN 1 AND 31),
	CONSTRAINT "recurring_costs_kind_columns_check" CHECK(("recurring_costs"."kind" = 'fixed' AND "recurring_costs"."amount" IS NOT NULL AND "recurring_costs"."renewal_month" IS NULL)
        OR ("recurring_costs"."kind" = 'annual_reserve' AND "recurring_costs"."amount" IS NOT NULL AND "recurring_costs"."amount" >= 1 AND "recurring_costs"."renewal_month" IS NOT NULL)
        OR ("recurring_costs"."kind" IN ('variable','occasional') AND "recurring_costs"."renewal_month" IS NULL))
);
--> statement-breakpoint
CREATE TABLE `reflection_deliveries` (
	`cycle_id` integer NOT NULL,
	`subscription_id` integer NOT NULL,
	`claimed` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`cycle_id`, `subscription_id`),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subscription_id`) REFERENCES `push_subscriptions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`default_salary` integer NOT NULL,
	`payday` integer NOT NULL,
	`reminder_offset_days` integer NOT NULL,
	`push_enabled` integer NOT NULL,
	`shortcut_default_category_id` integer,
	`sweep_rule` text NOT NULL,
	`sweep_repay_label` text,
	`sweep_repay_fixed` integer,
	`sweep_repay_ratio_bp` integer,
	`budget_box_revision` integer DEFAULT 0 NOT NULL,
	`category_revision` integer DEFAULT 0 NOT NULL,
	`recurring_cost_revision` integer DEFAULT 0 NOT NULL,
	`card_revision` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`shortcut_default_category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "settings_id_check" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_budget_box_revision_check" CHECK("settings"."budget_box_revision" >= 0),
	CONSTRAINT "settings_category_revision_check" CHECK("settings"."category_revision" >= 0),
	CONSTRAINT "settings_recurring_cost_revision_check" CHECK("settings"."recurring_cost_revision" >= 0),
	CONSTRAINT "settings_card_revision_check" CHECK("settings"."card_revision" >= 0),
	CONSTRAINT "settings_default_salary_check" CHECK("settings"."default_salary" BETWEEN 0 AND 100000000),
	CONSTRAINT "settings_payday_check" CHECK("settings"."payday" BETWEEN 1 AND 31),
	CONSTRAINT "settings_reminder_offset_days_check" CHECK("settings"."reminder_offset_days" BETWEEN 0 AND 27),
	CONSTRAINT "settings_push_enabled_check" CHECK("settings"."push_enabled" IN (0,1)),
	CONSTRAINT "settings_sweep_rule_check" CHECK("settings"."sweep_rule" IN ('savings_only','fixed','ratio')),
	CONSTRAINT "settings_sweep_repay_fixed_check" CHECK("settings"."sweep_repay_fixed" IS NULL OR "settings"."sweep_repay_fixed" BETWEEN 1 AND 100000000),
	CONSTRAINT "settings_sweep_repay_ratio_bp_check" CHECK("settings"."sweep_repay_ratio_bp" IS NULL OR "settings"."sweep_repay_ratio_bp" BETWEEN 0 AND 10000),
	CONSTRAINT "settings_sweep_rule_columns_check" CHECK(("settings"."sweep_rule" = 'savings_only' AND "settings"."sweep_repay_label" IS NULL AND "settings"."sweep_repay_fixed" IS NULL AND "settings"."sweep_repay_ratio_bp" IS NULL)
        OR ("settings"."sweep_rule" = 'fixed' AND "settings"."sweep_repay_label" IS NOT NULL AND length(CAST(trim("settings"."sweep_repay_label") AS BLOB)) > 0 AND "settings"."sweep_repay_fixed" IS NOT NULL AND "settings"."sweep_repay_ratio_bp" IS NULL)
        OR ("settings"."sweep_rule" = 'ratio' AND "settings"."sweep_repay_label" IS NOT NULL AND length(CAST(trim("settings"."sweep_repay_label") AS BLOB)) > 0 AND "settings"."sweep_repay_fixed" IS NULL AND "settings"."sweep_repay_ratio_bp" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE `settlement_balances` (
	`id` integer PRIMARY KEY NOT NULL,
	`settlement_id` integer NOT NULL,
	`place` text NOT NULL,
	`card_id` integer,
	`name` text,
	`amount` integer NOT NULL,
	FOREIGN KEY (`settlement_id`) REFERENCES `settlements`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`card_id`) REFERENCES `cards`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "settlement_balances_place_check" CHECK("settlement_balances"."place" IN ('main','debit','suica','paypay','cash','card')),
	CONSTRAINT "settlement_balances_amount_check" CHECK(typeof("settlement_balances"."amount") = 'integer' AND "settlement_balances"."amount" BETWEEN 0 AND 100000000),
	CONSTRAINT "settlement_balances_card_columns_check" CHECK(("settlement_balances"."place" = 'card' AND "settlement_balances"."card_id" IS NOT NULL AND "settlement_balances"."name" IS NOT NULL AND length(CAST(trim("settlement_balances"."name") AS BLOB)) > 0)
      OR ("settlement_balances"."place" <> 'card' AND "settlement_balances"."card_id" IS NULL AND "settlement_balances"."name" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `settlement_balances_settlement` ON `settlement_balances` (`settlement_id`);--> statement-breakpoint
CREATE INDEX `settlement_balances_card` ON `settlement_balances` (`card_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `settlement_balances_place_unique` ON `settlement_balances` (`settlement_id`,`place`) WHERE "settlement_balances"."place" <> 'card';--> statement-breakpoint
CREATE UNIQUE INDEX `settlement_balances_card_unique` ON `settlement_balances` (`settlement_id`,`card_id`) WHERE "settlement_balances"."place" = 'card';--> statement-breakpoint
CREATE TABLE `settlement_cost_lines` (
	`id` integer PRIMARY KEY NOT NULL,
	`settlement_id` integer NOT NULL,
	`source` text NOT NULL,
	`recurring_cost_id` integer,
	`rule_kind` text,
	`cost_group` text,
	`name` text NOT NULL,
	`charge_day` integer,
	`renewal_month` integer,
	`annual_amount` integer,
	`amount` integer,
	`confirmed` integer NOT NULL,
	`edited` integer DEFAULT 0 NOT NULL,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`settlement_id`) REFERENCES `settlements`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`recurring_cost_id`) REFERENCES `recurring_costs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "settlement_cost_lines_source_check" CHECK("settlement_cost_lines"."source" IN ('recurring_cost','adhoc')),
	CONSTRAINT "settlement_cost_lines_source_columns_check" CHECK(("settlement_cost_lines"."source" = 'recurring_cost'
        AND "settlement_cost_lines"."recurring_cost_id" IS NOT NULL
        AND "settlement_cost_lines"."rule_kind" IS NOT NULL AND "settlement_cost_lines"."rule_kind" IN ('fixed','annual_reserve','variable','occasional')
        AND "settlement_cost_lines"."cost_group" IS NOT NULL AND "settlement_cost_lines"."cost_group" IN ('living','subscription','debt_minimum','other')
        AND "settlement_cost_lines"."charge_day" IS NOT NULL AND typeof("settlement_cost_lines"."charge_day") = 'integer' AND "settlement_cost_lines"."charge_day" BETWEEN 1 AND 31)
      OR ("settlement_cost_lines"."source" = 'adhoc'
        AND "settlement_cost_lines"."recurring_cost_id" IS NULL
        AND "settlement_cost_lines"."rule_kind" IS NULL
        AND "settlement_cost_lines"."cost_group" IS NULL
        AND "settlement_cost_lines"."charge_day" IS NULL)),
	CONSTRAINT "settlement_cost_lines_annual_columns_check" CHECK(("settlement_cost_lines"."rule_kind" IS 'annual_reserve'
        AND "settlement_cost_lines"."renewal_month" IS NOT NULL AND typeof("settlement_cost_lines"."renewal_month") = 'integer' AND "settlement_cost_lines"."renewal_month" BETWEEN 1 AND 12
        AND "settlement_cost_lines"."annual_amount" IS NOT NULL AND typeof("settlement_cost_lines"."annual_amount") = 'integer' AND "settlement_cost_lines"."annual_amount" BETWEEN 1 AND 100000000)
      OR ("settlement_cost_lines"."rule_kind" IS NOT 'annual_reserve'
        AND "settlement_cost_lines"."renewal_month" IS NULL
        AND "settlement_cost_lines"."annual_amount" IS NULL)),
	CONSTRAINT "settlement_cost_lines_amount_columns_check" CHECK(("settlement_cost_lines"."confirmed" = 1 AND "settlement_cost_lines"."amount" IS NOT NULL AND typeof("settlement_cost_lines"."amount") = 'integer' AND "settlement_cost_lines"."amount" BETWEEN 0 AND 100000000)
      OR ("settlement_cost_lines"."confirmed" = 0 AND "settlement_cost_lines"."amount" IS NULL AND "settlement_cost_lines"."edited" = 0 AND "settlement_cost_lines"."rule_kind" IS 'variable')),
	CONSTRAINT "settlement_cost_lines_edited_check" CHECK("settlement_cost_lines"."edited" IN (0,1)),
	CONSTRAINT "settlement_cost_lines_name_check" CHECK(length(CAST(trim("settlement_cost_lines"."name") AS BLOB)) > 0)
);
--> statement-breakpoint
CREATE INDEX `settlement_cost_lines_settlement` ON `settlement_cost_lines` (`settlement_id`);--> statement-breakpoint
CREATE INDEX `settlement_cost_lines_recurring_cost` ON `settlement_cost_lines` (`recurring_cost_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `settlement_cost_lines_settlement_recurring_unique` ON `settlement_cost_lines` (`settlement_id`,`recurring_cost_id`);--> statement-breakpoint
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
	CONSTRAINT "settlement_transfers_label_check" CHECK(("settlement_transfers"."kind" = 'extra_repayment' AND "settlement_transfers"."label" IS NOT NULL AND length(CAST(trim("settlement_transfers"."label") AS BLOB)) > 0) OR ("settlement_transfers"."kind" <> 'extra_repayment' AND "settlement_transfers"."label" IS NULL)),
	CONSTRAINT "settlement_transfers_amount_check" CHECK(typeof("settlement_transfers"."amount") = 'integer' AND "settlement_transfers"."amount" >= 1)
);
--> statement-breakpoint
CREATE INDEX `settlement_transfers_settlement` ON `settlement_transfers` (`settlement_id`);--> statement-breakpoint
CREATE TABLE `settlements` (
	`id` integer PRIMARY KEY NOT NULL,
	`cycle_id` integer NOT NULL,
	`status` text NOT NULL,
	`current_step` integer NOT NULL,
	`salary` integer,
	`extra_income` integer DEFAULT 0 NOT NULL,
	`extra_income_memo` text,
	`balances_change_count` integer,
	`next_variable_budget` integer,
	`net_balance` integer,
	`charged_cost_total` integer,
	`previous_outflow` integer,
	`expected_net_balance` integer,
	`unrecorded_amount` integer,
	`flow_sweep` integer,
	`main_required` integer,
	`total_sweep` integer,
	`debit_refill` integer,
	`extra_repayment` integer,
	`savings` integer,
	`started_at` text NOT NULL,
	`completed_at` text,
	`pay_month` integer,
	CONSTRAINT "settlements_pay_month_check" CHECK("settlements"."pay_month" IS NULL OR ("settlements"."status" = 'completed' AND typeof("settlements"."pay_month") = 'integer' AND "settlements"."pay_month" BETWEEN 190001 AND 999912 AND "settlements"."pay_month" % 100 BETWEEN 1 AND 12)),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "settlements_status_check" CHECK("settlements"."status" IN ('draft','completed')),
	CONSTRAINT "settlements_current_step_check" CHECK(typeof("settlements"."current_step") = 'integer' AND "settlements"."current_step" BETWEEN 1 AND 5),
	CONSTRAINT "settlements_status_columns_check" CHECK(("settlements"."status" = 'completed' AND "settlements"."salary" IS NOT NULL AND "settlements"."balances_change_count" IS NOT NULL AND "settlements"."next_variable_budget" IS NOT NULL AND "settlements"."net_balance" IS NOT NULL AND "settlements"."charged_cost_total" IS NOT NULL AND "settlements"."previous_outflow" IS NOT NULL AND "settlements"."expected_net_balance" IS NOT NULL AND "settlements"."unrecorded_amount" IS NOT NULL AND "settlements"."flow_sweep" IS NOT NULL AND "settlements"."main_required" IS NOT NULL AND "settlements"."total_sweep" IS NOT NULL AND "settlements"."debit_refill" IS NOT NULL AND "settlements"."extra_repayment" IS NOT NULL AND "settlements"."savings" IS NOT NULL AND "settlements"."completed_at" IS NOT NULL) OR ("settlements"."status" = 'draft' AND "settlements"."next_variable_budget" IS NULL AND "settlements"."net_balance" IS NULL AND "settlements"."charged_cost_total" IS NULL AND "settlements"."previous_outflow" IS NULL AND "settlements"."expected_net_balance" IS NULL AND "settlements"."unrecorded_amount" IS NULL AND "settlements"."flow_sweep" IS NULL AND "settlements"."main_required" IS NULL AND "settlements"."total_sweep" IS NULL AND "settlements"."debit_refill" IS NULL AND "settlements"."extra_repayment" IS NULL AND "settlements"."savings" IS NULL AND "settlements"."completed_at" IS NULL)),
	CONSTRAINT "settlements_input_amounts_check" CHECK(("settlements"."salary" IS NULL OR (typeof("settlements"."salary") = 'integer' AND "settlements"."salary" BETWEEN 0 AND 100000000)) AND ("settlements"."extra_income" IS NULL OR (typeof("settlements"."extra_income") = 'integer' AND "settlements"."extra_income" BETWEEN 0 AND 100000000))),
	CONSTRAINT "settlements_non_negative_check" CHECK(("settlements"."balances_change_count" IS NULL OR (typeof("settlements"."balances_change_count") = 'integer' AND "settlements"."balances_change_count" >= 0)) AND ("settlements"."next_variable_budget" IS NULL OR (typeof("settlements"."next_variable_budget") = 'integer' AND "settlements"."next_variable_budget" >= 0)) AND ("settlements"."charged_cost_total" IS NULL OR (typeof("settlements"."charged_cost_total") = 'integer' AND "settlements"."charged_cost_total" >= 0)) AND ("settlements"."main_required" IS NULL OR (typeof("settlements"."main_required") = 'integer' AND "settlements"."main_required" >= 0)) AND ("settlements"."extra_repayment" IS NULL OR (typeof("settlements"."extra_repayment") = 'integer' AND "settlements"."extra_repayment" >= 0)) AND ("settlements"."savings" IS NULL OR (typeof("settlements"."savings") = 'integer' AND "settlements"."savings" >= 0))),
	CONSTRAINT "settlements_signed_integers_check" CHECK(("settlements"."net_balance" IS NULL OR typeof("settlements"."net_balance") = 'integer') AND ("settlements"."previous_outflow" IS NULL OR typeof("settlements"."previous_outflow") = 'integer') AND ("settlements"."expected_net_balance" IS NULL OR typeof("settlements"."expected_net_balance") = 'integer') AND ("settlements"."unrecorded_amount" IS NULL OR typeof("settlements"."unrecorded_amount") = 'integer') AND ("settlements"."flow_sweep" IS NULL OR typeof("settlements"."flow_sweep") = 'integer') AND ("settlements"."total_sweep" IS NULL OR typeof("settlements"."total_sweep") = 'integer') AND ("settlements"."debit_refill" IS NULL OR typeof("settlements"."debit_refill") = 'integer'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settlements_cycle_id_unique` ON `settlements` (`cycle_id`);