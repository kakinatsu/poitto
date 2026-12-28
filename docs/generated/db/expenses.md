# expenses

## Description

支出（schema §4.3）

<details>
<summary><strong>Table Definition</strong></summary>

```sql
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
	`updated_at` text NOT NULL, `from_savings` integer DEFAULT 0 NOT NULL CONSTRAINT "expenses_from_savings_check" CHECK("from_savings" IN (0,1)),
	FOREIGN KEY (`cycle_id`) REFERENCES `cycles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "expenses_amount_check" CHECK(typeof("expenses"."amount") = 'integer' AND "expenses"."amount" BETWEEN 0 AND 100000000),
	CONSTRAINT "expenses_points_used_check" CHECK(typeof("expenses"."points_used") = 'integer' AND "expenses"."points_used" BETWEEN 0 AND 100000000),
	CONSTRAINT "expenses_spent_check" CHECK("expenses"."amount" + "expenses"."points_used" >= 1),
	CONSTRAINT "expenses_source_check" CHECK("expenses"."source" IN ('web','shortcut'))
)
```

</details>

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | INTEGER |  | false |  |  |  |
| cycle_id | INTEGER |  | false |  | [cycles](cycles.md) | 所属するサイクル。登録した時点で開いているサイクル［要件 §5.3］ |
| occurred_on | TEXT |  | false |  |  | 支出日（JST の YYYY-MM-DD） |
| amount | INTEGER |  | false |  |  | 支出額。ポイントの分を差し引いた額［要件 §5.2・§6］ |
| points_used | INTEGER | 0 | false |  |  | 使ったポイント［要件 §5.2］ |
| category_id | INTEGER |  | false |  | [categories](categories.md) | カテゴリ［要件 §5.2］ |
| memo | TEXT |  | true |  |  | 用途メモ［要件 §5.2・§5.7］ |
| source | TEXT |  | false |  |  | 登録経路（web／shortcut） |
| client_request_id | TEXT |  | true |  |  | ショートカットの二重送信を弾くための ID［仮定 A4］ |
| created_at | TEXT |  | false |  |  |  |
| updated_at | TEXT |  | false |  |  |  |
| from_savings | INTEGER | 0 | false |  |  | 貯金口座が負担する支出か（0／1）。1 なら予算の枠から除き、精算で貯金口座から戻す［要件 §5.2・§6］ |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| id | PRIMARY KEY | PRIMARY KEY (id) |
| - (Foreign key ID: 0) | FOREIGN KEY | FOREIGN KEY (category_id) REFERENCES categories (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE |
| - (Foreign key ID: 1) | FOREIGN KEY | FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE |
| - | CHECK | CHECK("from_savings" IN (0,1)) |
| - | CHECK | CHECK(typeof("expenses"."amount") = 'integer' AND "expenses"."amount" BETWEEN 0 AND 100000000) |
| - | CHECK | CHECK(typeof("expenses"."points_used") = 'integer' AND "expenses"."points_used" BETWEEN 0 AND 100000000) |
| - | CHECK | CHECK("expenses"."amount" + "expenses"."points_used" >= 1) |
| - | CHECK | CHECK("expenses"."source" IN ('web','shortcut')) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| expenses_category | CREATE INDEX `expenses_category` ON `expenses` (`category_id`) |
| expenses_occurred_on | CREATE INDEX `expenses_occurred_on` ON `expenses` (`occurred_on`) |
| expenses_cycle_category | CREATE INDEX `expenses_cycle_category` ON `expenses` (`cycle_id`,`category_id`) |
| expenses_client_request_id_unique | CREATE UNIQUE INDEX `expenses_client_request_id_unique` ON `expenses` (`client_request_id`) |

## Triggers

| Name | Definition |
| ---- | ---------- |
| expenses_closed_cycle_insert | CREATE TRIGGER `expenses_closed_cycle_insert` BEFORE INSERT ON `expenses`<br />WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = NEW.`cycle_id`) IS NOT NULL<br />BEGIN<br />  SELECT RAISE(ABORT, 'cycle_closed');<br />END |
| expenses_closed_cycle_update | CREATE TRIGGER `expenses_closed_cycle_update` BEFORE UPDATE ON `expenses`<br />WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = OLD.`cycle_id`) IS NOT NULL<br />  OR (SELECT `closed_at` FROM `cycles` WHERE `id` = NEW.`cycle_id`) IS NOT NULL<br />BEGIN<br />  SELECT RAISE(ABORT, 'cycle_closed');<br />END |
| expenses_closed_cycle_delete | CREATE TRIGGER `expenses_closed_cycle_delete` BEFORE DELETE ON `expenses`<br />WHEN (SELECT `closed_at` FROM `cycles` WHERE `id` = OLD.`cycle_id`) IS NOT NULL<br />BEGIN<br />  SELECT RAISE(ABORT, 'cycle_closed');<br />END |
| expenses_change_insert | CREATE TRIGGER `expenses_change_insert` AFTER INSERT ON `expenses`<br />BEGIN<br />  UPDATE `cycles` SET `expense_change_count` = `expense_change_count` + 1 WHERE `id` = NEW.`cycle_id`;<br />END |
| expenses_change_update | CREATE TRIGGER `expenses_change_update` AFTER UPDATE ON `expenses`<br />BEGIN<br />  UPDATE `cycles` SET `expense_change_count` = `expense_change_count` + 1 WHERE `id` IN (OLD.`cycle_id`, NEW.`cycle_id`);<br />END |
| expenses_change_delete | CREATE TRIGGER `expenses_change_delete` AFTER DELETE ON `expenses`<br />BEGIN<br />  UPDATE `cycles` SET `expense_change_count` = `expense_change_count` + 1 WHERE `id` = OLD.`cycle_id`;<br />END |

## Relations

```mermaid
erDiagram

"expenses" }o--|| "cycles" : "FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"expenses" }o--|| "categories" : "FOREIGN KEY (category_id) REFERENCES categories (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"

"expenses" {
  INTEGER id
  INTEGER cycle_id FK
  TEXT occurred_on
  INTEGER amount
  INTEGER points_used
  INTEGER category_id FK
  TEXT memo
  TEXT source
  TEXT client_request_id
  TEXT created_at
  TEXT updated_at
  INTEGER from_savings
}
"cycles" {
  INTEGER id
  TEXT started_at
  INTEGER opening_net_balance
  INTEGER expense_change_count
  TEXT closed_at
  INTEGER reflection_started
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
