CREATE TABLE `settlement_cost_lines` (
	`id` integer PRIMARY KEY NOT NULL,
	`settlement_id` integer NOT NULL,
	`source` text NOT NULL,
	`recurring_cost_id` integer,
	`rule_kind` text,
	`cost_group` text,
	`name` text NOT NULL,
	`amount` integer,
	`confirmed` integer NOT NULL,
	`edited` integer DEFAULT 0 NOT NULL,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`settlement_id`) REFERENCES `settlements`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recurring_cost_id`) REFERENCES `recurring_costs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "settlement_cost_lines_source_columns_check" CHECK(
      ("settlement_cost_lines"."source" = 'recurring_cost' AND "settlement_cost_lines"."recurring_cost_id" IS NOT NULL AND "settlement_cost_lines"."rule_kind" IS NOT NULL
        AND "settlement_cost_lines"."rule_kind" IN ('fixed','annual_reserve','variable','occasional') AND "settlement_cost_lines"."cost_group" IS NOT NULL
        AND "settlement_cost_lines"."cost_group" IN ('living','subscription','debt_minimum','other'))
      OR ("settlement_cost_lines"."source" IN ('adhoc','pre_start') AND "settlement_cost_lines"."recurring_cost_id" IS NULL AND "settlement_cost_lines"."rule_kind" IS NULL AND "settlement_cost_lines"."cost_group" IS NULL)),
	CONSTRAINT "settlement_cost_lines_amount_columns_check" CHECK(
      ("settlement_cost_lines"."confirmed" = 1 AND "settlement_cost_lines"."amount" IS NOT NULL AND typeof("settlement_cost_lines"."amount") = 'integer' AND "settlement_cost_lines"."amount" BETWEEN 0 AND 100000000)
      OR ("settlement_cost_lines"."confirmed" = 0 AND "settlement_cost_lines"."amount" IS NULL AND "settlement_cost_lines"."edited" = 0
        AND ("settlement_cost_lines"."source" = 'pre_start' OR coalesce("settlement_cost_lines"."rule_kind" = 'variable', 0)))),
	CONSTRAINT "settlement_cost_lines_edited_check" CHECK("settlement_cost_lines"."edited" IN (0,1)),
	CONSTRAINT "settlement_cost_lines_name_check" CHECK(length(CAST(trim("settlement_cost_lines"."name") AS BLOB)) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settlement_cost_lines_recurring_unique` ON `settlement_cost_lines` (`settlement_id`,`recurring_cost_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `settlement_cost_lines_pre_start_unique` ON `settlement_cost_lines` (`settlement_id`) WHERE "settlement_cost_lines"."source" = 'pre_start';--> statement-breakpoint
CREATE TABLE `settlements` (
	`id` integer PRIMARY KEY NOT NULL,
	`cycle_id` integer NOT NULL,
	`status` text NOT NULL,
	`current_step` integer NOT NULL,
	`salary` integer,
	`extra_income` integer DEFAULT 0 NOT NULL,
	`extra_income_memo` text,
	`debit_actual_balance` integer,
	`debit_balance_change_count` integer,
	`external_recorded_total` integer,
	`external_actual` integer,
	`next_variable_budget` integer,
	`debit_spent` integer,
	`unrecorded_amount` integer,
	`main_surplus` integer,
	`variable_surplus` integer,
	`total_sweep` integer,
	`debit_refill` integer,
	`extra_repayment` integer,
	`savings` integer,
	`started_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "settlements_current_step_check" CHECK(typeof("settlements"."current_step") = 'integer' AND "settlements"."current_step" BETWEEN 1 AND 6),
	CONSTRAINT "settlements_status_columns_check" CHECK(("settlements"."status" = 'completed' AND "settlements"."salary" IS NOT NULL AND "settlements"."debit_actual_balance" IS NOT NULL AND "settlements"."debit_balance_change_count" IS NOT NULL AND "settlements"."external_recorded_total" IS NOT NULL AND "settlements"."external_actual" IS NOT NULL AND "settlements"."next_variable_budget" IS NOT NULL AND "settlements"."debit_spent" IS NOT NULL AND "settlements"."unrecorded_amount" IS NOT NULL AND "settlements"."main_surplus" IS NOT NULL AND "settlements"."variable_surplus" IS NOT NULL AND "settlements"."total_sweep" IS NOT NULL AND "settlements"."debit_refill" IS NOT NULL AND "settlements"."extra_repayment" IS NOT NULL AND "settlements"."savings" IS NOT NULL AND "settlements"."completed_at" IS NOT NULL) OR ("settlements"."status" = 'draft' AND "settlements"."next_variable_budget" IS NULL AND "settlements"."debit_spent" IS NULL AND "settlements"."unrecorded_amount" IS NULL AND "settlements"."main_surplus" IS NULL AND "settlements"."variable_surplus" IS NULL AND "settlements"."total_sweep" IS NULL AND "settlements"."debit_refill" IS NULL AND "settlements"."extra_repayment" IS NULL AND "settlements"."savings" IS NULL AND "settlements"."completed_at" IS NULL)),
	CONSTRAINT "settlements_debit_pair_check" CHECK(("settlements"."debit_actual_balance" IS NULL) = ("settlements"."debit_balance_change_count" IS NULL)),
	CONSTRAINT "settlements_external_pair_check" CHECK(("settlements"."external_recorded_total" IS NULL) = ("settlements"."external_actual" IS NULL)),
	CONSTRAINT "settlements_input_amounts_check" CHECK(("settlements"."salary" IS NULL OR (typeof("settlements"."salary") = 'integer' AND "settlements"."salary" BETWEEN 0 AND 100000000)) AND ("settlements"."extra_income" IS NULL OR (typeof("settlements"."extra_income") = 'integer' AND "settlements"."extra_income" BETWEEN 0 AND 100000000)) AND ("settlements"."debit_actual_balance" IS NULL OR (typeof("settlements"."debit_actual_balance") = 'integer' AND "settlements"."debit_actual_balance" BETWEEN 0 AND 100000000)) AND ("settlements"."next_variable_budget" IS NULL OR (typeof("settlements"."next_variable_budget") = 'integer' AND "settlements"."next_variable_budget" BETWEEN 0 AND 100000000))),
	CONSTRAINT "settlements_external_amounts_check" CHECK(("settlements"."external_recorded_total" IS NULL OR (typeof("settlements"."external_recorded_total") = 'integer' AND "settlements"."external_recorded_total" BETWEEN 0 AND 1000000000000)) AND ("settlements"."external_actual" IS NULL OR (typeof("settlements"."external_actual") = 'integer' AND "settlements"."external_actual" BETWEEN 0 AND 1000000000000))),
	CONSTRAINT "settlements_non_negative_check" CHECK(("settlements"."savings" IS NULL OR "settlements"."savings" >= 0) AND ("settlements"."extra_repayment" IS NULL OR "settlements"."extra_repayment" >= 0) AND ("settlements"."debit_balance_change_count" IS NULL OR "settlements"."debit_balance_change_count" >= 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `settlements_cycle_id_unique` ON `settlements` (`cycle_id`);