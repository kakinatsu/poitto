# settings

## Description

単一行の全体設定（schema §3.1）。行がない状態は未セットアップ

<details>
<summary><strong>Table Definition</strong></summary>

```sql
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
)
```

</details>

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | INTEGER |  | false |  |  |  |
| default_salary | INTEGER |  | false |  |  | 精算ステップ1の給料の初期値［要件 §5.3-1］ |
| payday | INTEGER |  | false |  |  | 給料日（毎月の日）。その月にない日は月末日として扱う［要件 §5.4］ |
| reminder_offset_days | INTEGER |  | false |  |  | 給料日から精算目安日までの日数 N。通知と予算の日数計算にだけ使い、締め日には使わない［要件 §4・§5.4］ |
| push_enabled | INTEGER |  | false |  |  | プッシュ通知の有効（1）／無効（0）［要件 §5.4］ |
| shortcut_default_category_id | INTEGER |  | true |  | [categories](categories.md) | ショートカットでカテゴリを省略したときの既定カテゴリ［要件 §5.2・§5.4、決定 Q3・Q5］ |
| sweep_rule | TEXT |  | false |  |  | 配分ルール。savings_only は全額貯金、fixed は固定額、ratio は比率で追加返済［要件 §5.4・§6］ |
| sweep_repay_label | TEXT |  | true |  |  | 追加返済先の名称［要件 §5.4］ |
| sweep_repay_fixed | INTEGER |  | true |  |  | sweep_rule が fixed のときの追加返済額［要件 §6］ |
| sweep_repay_ratio_bp | INTEGER |  | true |  |  | sweep_rule が ratio のときの追加返済の比率（ベーシスポイント、10000 = 100%） |
| budget_box_revision | INTEGER | 0 | false |  |  | 予算の枠の一覧の同時更新を検知する版番号（schema §4.5） |
| category_revision | INTEGER | 0 | false |  |  | カテゴリ一覧の同時更新を検知する版番号（schema §4.5） |
| recurring_cost_revision | INTEGER | 0 | false |  |  | 定期支出マスタ一覧の同時更新を検知する版番号（schema §4.5） |
| card_revision | INTEGER | 0 | false |  |  | カード一覧の同時更新を検知する版番号（schema §4.5） |
| updated_at | TEXT |  | false |  |  |  |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| id | PRIMARY KEY | PRIMARY KEY (id) |
| - (Foreign key ID: 0) | FOREIGN KEY | FOREIGN KEY (shortcut_default_category_id) REFERENCES categories (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE |
| - | CHECK | CHECK("settings"."id" = 1) |
| - | CHECK | CHECK("settings"."budget_box_revision" >= 0) |
| - | CHECK | CHECK("settings"."category_revision" >= 0) |
| - | CHECK | CHECK("settings"."recurring_cost_revision" >= 0) |
| - | CHECK | CHECK("settings"."card_revision" >= 0) |
| - | CHECK | CHECK("settings"."default_salary" BETWEEN 0 AND 100000000) |
| - | CHECK | CHECK("settings"."payday" BETWEEN 1 AND 31) |
| - | CHECK | CHECK("settings"."reminder_offset_days" BETWEEN 0 AND 27) |
| - | CHECK | CHECK("settings"."push_enabled" IN (0,1)) |
| - | CHECK | CHECK("settings"."sweep_rule" IN ('savings_only','fixed','ratio')) |
| - | CHECK | CHECK("settings"."sweep_repay_fixed" IS NULL OR "settings"."sweep_repay_fixed" BETWEEN 1 AND 100000000) |
| - | CHECK | CHECK("settings"."sweep_repay_ratio_bp" IS NULL OR "settings"."sweep_repay_ratio_bp" BETWEEN 0 AND 10000) |
| - | CHECK | CHECK(("settings"."sweep_rule" = 'savings_only' AND "settings"."sweep_repay_label" IS NULL AND "settings"."sweep_repay_fixed" IS NULL AND "settings"."sweep_repay_ratio_bp" IS NULL) OR ("settings"."sweep_rule" = 'fixed' AND "settings"."sweep_repay_label" IS NOT NULL AND length(CAST(trim("settings"."sweep_repay_label") AS BLOB)) > 0 AND "settings"."sweep_repay_fixed" IS NOT NULL AND "settings"."sweep_repay_ratio_bp" IS NULL) OR ("settings"."sweep_rule" = 'ratio' AND "settings"."sweep_repay_label" IS NOT NULL AND length(CAST(trim("settings"."sweep_repay_label") AS BLOB)) > 0 AND "settings"."sweep_repay_fixed" IS NULL AND "settings"."sweep_repay_ratio_bp" IS NOT NULL)) |

## Triggers

| Name | Definition |
| ---- | ---------- |
| settings_budget_box_revision_guard | CREATE TRIGGER `settings_budget_box_revision_guard` BEFORE UPDATE OF `budget_box_revision` ON `settings`<br />WHEN NEW.`budget_box_revision` <> OLD.`budget_box_revision` + 1<br />BEGIN<br />  SELECT RAISE(ABORT, 'budget_boxes_changed');<br />END |
| settings_category_revision_guard | CREATE TRIGGER `settings_category_revision_guard` BEFORE UPDATE OF `category_revision` ON `settings`<br />WHEN NEW.`category_revision` <> OLD.`category_revision` + 1<br />BEGIN<br />  SELECT RAISE(ABORT, 'categories_changed');<br />END |
| settings_recurring_cost_revision_guard | CREATE TRIGGER `settings_recurring_cost_revision_guard` BEFORE UPDATE OF `recurring_cost_revision` ON `settings`<br />WHEN NEW.`recurring_cost_revision` <> OLD.`recurring_cost_revision` + 1<br />BEGIN<br />  SELECT RAISE(ABORT, 'recurring_costs_changed');<br />END |
| settings_card_revision_guard | CREATE TRIGGER `settings_card_revision_guard` BEFORE UPDATE OF `card_revision` ON `settings`<br />WHEN NEW.`card_revision` <> OLD.`card_revision` + 1<br />BEGIN<br />  SELECT RAISE(ABORT, 'cards_changed');<br />END |
| settings_shortcut_category_insert_guard | CREATE TRIGGER `settings_shortcut_category_insert_guard` BEFORE INSERT ON `settings`<br />WHEN NEW.`shortcut_default_category_id` IS NOT NULL<br />BEGIN<br />  SELECT CASE<br />    WHEN NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id`)<br />      THEN RAISE(ABORT, 'shortcut_category_not_found')<br />    WHEN EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id` AND `archived_at` IS NOT NULL)<br />      THEN RAISE(ABORT, 'shortcut_category_already_archived')<br />  END;<br />END |
| settings_shortcut_category_guard | CREATE TRIGGER `settings_shortcut_category_guard` BEFORE UPDATE OF `shortcut_default_category_id` ON `settings`<br />WHEN NEW.`shortcut_default_category_id` IS NOT NULL<br />BEGIN<br />  SELECT CASE<br />    WHEN NOT EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id`)<br />      THEN RAISE(ABORT, 'shortcut_category_not_found')<br />    WHEN EXISTS (SELECT 1 FROM `categories` WHERE `id` = NEW.`shortcut_default_category_id` AND `archived_at` IS NOT NULL)<br />      THEN RAISE(ABORT, 'shortcut_category_already_archived')<br />  END;<br />END |

## Relations

```mermaid
erDiagram

"settings" }o--o| "categories" : "FOREIGN KEY (shortcut_default_category_id) REFERENCES categories (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"

"settings" {
  INTEGER id
  INTEGER default_salary
  INTEGER payday
  INTEGER reminder_offset_days
  INTEGER push_enabled
  INTEGER shortcut_default_category_id FK
  TEXT sweep_rule
  TEXT sweep_repay_label
  INTEGER sweep_repay_fixed
  INTEGER sweep_repay_ratio_bp
  INTEGER budget_box_revision
  INTEGER category_revision
  INTEGER recurring_cost_revision
  INTEGER card_revision
  TEXT updated_at
}
"categories" {
  INTEGER id
  TEXT name
  INTEGER budget_box_id FK
  INTEGER sort_order
  TEXT archived_at
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
