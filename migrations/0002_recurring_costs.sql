CREATE TABLE `recurring_costs` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`cost_group` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer,
	`renewal_month` integer,
	`sort_order` integer NOT NULL,
	`archived_at` text,
	CONSTRAINT "recurring_costs_name_check" CHECK(length(CAST(trim("recurring_costs"."name") AS BLOB)) > 0),
	CONSTRAINT "recurring_costs_group_check" CHECK("recurring_costs"."cost_group" IN ('living','subscription','debt_minimum','other')),
	CONSTRAINT "recurring_costs_amount_check" CHECK("recurring_costs"."amount" IS NULL OR (typeof("recurring_costs"."amount") = 'integer' AND "recurring_costs"."amount" BETWEEN 0 AND 100000000)),
	CONSTRAINT "recurring_costs_renewal_month_check" CHECK("recurring_costs"."renewal_month" IS NULL OR (typeof("recurring_costs"."renewal_month") = 'integer' AND "recurring_costs"."renewal_month" BETWEEN 1 AND 12)),
	CONSTRAINT "recurring_costs_kind_columns_check" CHECK(("recurring_costs"."kind" = 'fixed' AND "recurring_costs"."amount" IS NOT NULL AND "recurring_costs"."renewal_month" IS NULL)
        OR ("recurring_costs"."kind" = 'annual_reserve' AND "recurring_costs"."amount" IS NOT NULL AND "recurring_costs"."amount" >= 1 AND "recurring_costs"."renewal_month" IS NOT NULL)
        OR ("recurring_costs"."kind" IN ('variable','occasional') AND "recurring_costs"."renewal_month" IS NULL))
);
--> statement-breakpoint
ALTER TABLE `settings` ADD `recurring_cost_revision` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- 一覧を読んでから書くまでの割り込みを検出し、バッチ全体を取り消す。
CREATE TRIGGER `settings_recurring_cost_revision_guard` BEFORE UPDATE OF `recurring_cost_revision` ON `settings`
WHEN NEW.`recurring_cost_revision` <> OLD.`recurring_cost_revision` + 1
BEGIN
  SELECT RAISE(ABORT, 'recurring_costs_changed');
END;
--> statement-breakpoint
-- 設定の更新とカテゴリのアーカイブが重なっても、アーカイブ済みを既定にできない。
CREATE TRIGGER `settings_shortcut_category_guard` BEFORE UPDATE OF `shortcut_default_category_id` ON `settings`
WHEN NEW.`shortcut_default_category_id` IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id`)
      THEN RAISE(ABORT, 'shortcut_category_not_found')
    WHEN EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id` AND `archived_at` IS NOT NULL)
      THEN RAISE(ABORT, 'shortcut_category_already_archived')
  END;
END;
--> statement-breakpoint
CREATE TRIGGER `categories_shortcut_default_guard` BEFORE UPDATE OF `archived_at` ON `categories`
WHEN NEW.`archived_at` IS NOT NULL AND EXISTS (
  SELECT 1 FROM `settings` WHERE `shortcut_default_category_id` = NEW.`id`
)
BEGIN
  SELECT RAISE(ABORT, 'shortcut_default_category_archived');
END;
