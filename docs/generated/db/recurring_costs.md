# recurring_costs

## Description

定期支出マスタ（家賃・光熱費・サブスク・年払い積立・最低返済額）（schema §3.4）

<details>
<summary><strong>Table Definition</strong></summary>

```sql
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
)
```

</details>

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | INTEGER |  | false | [settlement_cost_lines](settlement_cost_lines.md) [settlement_unreflected_costs](settlement_unreflected_costs.md) |  |  |
| name | TEXT |  | false |  |  | 名称（例：家賃・電気代・借入最低返済） |
| cost_group | TEXT |  | false |  |  | 区分（生活費／サブスク／最低返済／その他）［要件 §5.4、仮定 A3］ |
| kind | TEXT |  | false |  |  | 発生パターン（毎月定額／年払い積立／毎月変動／不定期）［要件 §4 用語］ |
| amount | INTEGER |  | true |  |  | 基準額。fixed は 1 サイクルあたり、annual_reserve は年額、variable・occasional は任意の目安額 |
| renewal_month | INTEGER |  | true |  |  | annual_reserve のときの更新月 |
| charge_day | INTEGER |  | false |  |  | 引き落とし日（月の日）。年払いは更新月のこの日［要件 §4 用語・§5.4］ |
| sort_order | INTEGER |  | false |  |  | 表示順 |
| archived_at | TEXT |  | true |  |  | 完済・解約したときにアーカイブした時刻［要件 §5.4］ |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| id | PRIMARY KEY | PRIMARY KEY (id) |
| - | CHECK | CHECK(length(CAST(trim("recurring_costs"."name") AS BLOB)) > 0) |
| - | CHECK | CHECK("recurring_costs"."cost_group" IN ('living','subscription','debt_minimum','other')) |
| - | CHECK | CHECK("recurring_costs"."kind" IN ('fixed','annual_reserve','variable','occasional')) |
| - | CHECK | CHECK("recurring_costs"."amount" IS NULL OR (typeof("recurring_costs"."amount") = 'integer' AND "recurring_costs"."amount" BETWEEN 0 AND 100000000)) |
| - | CHECK | CHECK("recurring_costs"."renewal_month" IS NULL OR (typeof("recurring_costs"."renewal_month") = 'integer' AND "recurring_costs"."renewal_month" BETWEEN 1 AND 12)) |
| - | CHECK | CHECK(typeof("recurring_costs"."charge_day") = 'integer' AND "recurring_costs"."charge_day" BETWEEN 1 AND 31) |
| - | CHECK | CHECK(("recurring_costs"."kind" = 'fixed' AND "recurring_costs"."amount" IS NOT NULL AND "recurring_costs"."renewal_month" IS NULL) OR ("recurring_costs"."kind" = 'annual_reserve' AND "recurring_costs"."amount" IS NOT NULL AND "recurring_costs"."amount" >= 1 AND "recurring_costs"."renewal_month" IS NOT NULL) OR ("recurring_costs"."kind" IN ('variable','occasional') AND "recurring_costs"."renewal_month" IS NULL)) |

## Relations

```mermaid
erDiagram

"settlement_cost_lines" }o--o| "recurring_costs" : "FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_unreflected_costs" |o--|| "recurring_costs" : "FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"

"recurring_costs" {
  INTEGER id
  TEXT name
  TEXT cost_group
  TEXT kind
  INTEGER amount
  INTEGER renewal_month
  INTEGER charge_day
  INTEGER sort_order
  TEXT archived_at
}
"settlement_cost_lines" {
  INTEGER id
  INTEGER settlement_id FK
  TEXT source
  INTEGER recurring_cost_id FK
  TEXT rule_kind
  TEXT cost_group
  TEXT name
  INTEGER charge_day
  INTEGER renewal_month
  INTEGER annual_amount
  INTEGER amount
  INTEGER confirmed
  INTEGER edited
  INTEGER sort_order
}
"settlement_unreflected_costs" {
  INTEGER settlement_id PK
  INTEGER recurring_cost_id PK
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
