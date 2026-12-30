# settlement_cost_lines

## Description

精算のステップ2 で確認・修正した定期支出と臨時固定費の行（schema §5.2）

<details>
<summary><strong>Table Definition</strong></summary>

```sql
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
	`sort_order` integer NOT NULL, `interval_months` integer DEFAULT 12 NOT NULL CONSTRAINT "settlement_cost_lines_interval_months_check" CHECK(typeof("interval_months") = 'integer' AND "interval_months" BETWEEN 2 AND 60 AND ("rule_kind" IS 'annual_reserve' OR "interval_months" = 12)), `renewal_year` integer CONSTRAINT "settlement_cost_lines_renewal_year_check" CHECK(("renewal_year" IS NULL AND "interval_months" IN (2, 3, 4, 6, 12)) OR ("renewal_year" IS NOT NULL AND "rule_kind" IS 'annual_reserve' AND "interval_months" NOT IN (2, 3, 4, 6, 12) AND typeof("renewal_year") = 'integer' AND "renewal_year" BETWEEN 1900 AND 9999)),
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
)
```

</details>

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | INTEGER |  | false |  |  |  |
| settlement_id | INTEGER |  | false |  | [settlements](settlements.md) | 属する精算 |
| source | TEXT |  | false |  |  | 行の種別。recurring_cost は定期支出の写し、adhoc は臨時固定費［要件 §4 用語］ |
| recurring_cost_id | INTEGER |  | true |  | [recurring_costs](recurring_costs.md) | 写し元の定期支出。adhoc は NULL |
| rule_kind | TEXT |  | true |  |  | 発生パターンの写し |
| cost_group | TEXT |  | true |  |  | 区分の写し |
| name | TEXT |  | false |  |  | 名称の写し |
| charge_day | INTEGER |  | true |  |  | 引き落とし日の写し。adhoc は NULL |
| renewal_month | INTEGER |  | true |  |  | 基準となる引き落とし月の写し。annual_reserve のときだけ非 NULL |
| annual_amount | INTEGER |  | true |  |  | 1 回の額の写し。annual_reserve のときだけ非 NULL |
| amount | INTEGER |  | true |  |  | このサイクルの実績額。未確定の variable は NULL |
| confirmed | INTEGER |  | false |  |  | 確定済みか（0／1）［要件 §5.3-2］ |
| edited | INTEGER | 0 | false |  |  | 利用者が金額を手で上書き・入力したか（0／1）。下書きの再開時にマスタの変更を反映するかの判定に使う［要件 §5.3］ |
| sort_order | INTEGER |  | false |  |  | 表示順 |
| interval_months | INTEGER | 12 | false |  |  | 引き落とし間隔（2〜60 か月ごと）の写し。annual_reserve 以外は 12 固定 |
| renewal_year | INTEGER |  | true |  |  | 基準となる引き落とし年の写し。interval_months が 12 の約数なら NULL |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| id | PRIMARY KEY | PRIMARY KEY (id) |
| - (Foreign key ID: 0) | FOREIGN KEY | FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE |
| - (Foreign key ID: 1) | FOREIGN KEY | FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE |
| - | CHECK | CHECK(typeof("interval_months") = 'integer' AND "interval_months" BETWEEN 2 AND 60 AND ("rule_kind" IS 'annual_reserve' OR "interval_months" = 12)) |
| - | CHECK | CHECK(("renewal_year" IS NULL AND "interval_months" IN (2, 3, 4, 6, 12)) OR ("renewal_year" IS NOT NULL AND "rule_kind" IS 'annual_reserve' AND "interval_months" NOT IN (2, 3, 4, 6, 12) AND typeof("renewal_year") = 'integer' AND "renewal_year" BETWEEN 1900 AND 9999)) |
| - | CHECK | CHECK("settlement_cost_lines"."source" IN ('recurring_cost','adhoc')) |
| - | CHECK | CHECK(("settlement_cost_lines"."source" = 'recurring_cost' AND "settlement_cost_lines"."recurring_cost_id" IS NOT NULL AND "settlement_cost_lines"."rule_kind" IS NOT NULL AND "settlement_cost_lines"."rule_kind" IN ('fixed','annual_reserve','variable','occasional') AND "settlement_cost_lines"."cost_group" IS NOT NULL AND "settlement_cost_lines"."cost_group" IN ('living','subscription','debt_minimum','other') AND "settlement_cost_lines"."charge_day" IS NOT NULL AND typeof("settlement_cost_lines"."charge_day") = 'integer' AND "settlement_cost_lines"."charge_day" BETWEEN 1 AND 31) OR ("settlement_cost_lines"."source" = 'adhoc' AND "settlement_cost_lines"."recurring_cost_id" IS NULL AND "settlement_cost_lines"."rule_kind" IS NULL AND "settlement_cost_lines"."cost_group" IS NULL AND "settlement_cost_lines"."charge_day" IS NULL)) |
| - | CHECK | CHECK(("settlement_cost_lines"."rule_kind" IS 'annual_reserve' AND "settlement_cost_lines"."renewal_month" IS NOT NULL AND typeof("settlement_cost_lines"."renewal_month") = 'integer' AND "settlement_cost_lines"."renewal_month" BETWEEN 1 AND 12 AND "settlement_cost_lines"."annual_amount" IS NOT NULL AND typeof("settlement_cost_lines"."annual_amount") = 'integer' AND "settlement_cost_lines"."annual_amount" BETWEEN 1 AND 100000000) OR ("settlement_cost_lines"."rule_kind" IS NOT 'annual_reserve' AND "settlement_cost_lines"."renewal_month" IS NULL AND "settlement_cost_lines"."annual_amount" IS NULL)) |
| - | CHECK | CHECK(("settlement_cost_lines"."confirmed" = 1 AND "settlement_cost_lines"."amount" IS NOT NULL AND typeof("settlement_cost_lines"."amount") = 'integer' AND "settlement_cost_lines"."amount" BETWEEN 0 AND 100000000) OR ("settlement_cost_lines"."confirmed" = 0 AND "settlement_cost_lines"."amount" IS NULL AND "settlement_cost_lines"."edited" = 0 AND "settlement_cost_lines"."rule_kind" IS 'variable')) |
| - | CHECK | CHECK("settlement_cost_lines"."edited" IN (0,1)) |
| - | CHECK | CHECK(length(CAST(trim("settlement_cost_lines"."name") AS BLOB)) > 0) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| settlement_cost_lines_settlement_recurring_unique | CREATE UNIQUE INDEX `settlement_cost_lines_settlement_recurring_unique` ON `settlement_cost_lines` (`settlement_id`,`recurring_cost_id`) |
| settlement_cost_lines_recurring_cost | CREATE INDEX `settlement_cost_lines_recurring_cost` ON `settlement_cost_lines` (`recurring_cost_id`) |
| settlement_cost_lines_settlement | CREATE INDEX `settlement_cost_lines_settlement` ON `settlement_cost_lines` (`settlement_id`) |

## Relations

```mermaid
erDiagram

"settlement_cost_lines" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_cost_lines" }o--o| "recurring_costs" : "FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"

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
  INTEGER interval_months
  INTEGER renewal_year
}
"settlements" {
  INTEGER id
  INTEGER cycle_id FK
  TEXT status
  INTEGER current_step
  INTEGER salary
  INTEGER extra_income
  TEXT extra_income_memo
  INTEGER balances_change_count
  INTEGER next_variable_budget
  INTEGER net_balance
  INTEGER charged_cost_total
  INTEGER previous_outflow
  INTEGER expected_net_balance
  INTEGER unrecorded_amount
  INTEGER flow_sweep
  INTEGER main_required
  INTEGER total_sweep
  INTEGER debit_refill
  INTEGER extra_repayment
  INTEGER savings
  TEXT started_at
  TEXT completed_at
  INTEGER pay_month
}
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
  INTEGER interval_months
  INTEGER renewal_year
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
