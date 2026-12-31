# settlements

## Description

精算。1 サイクルにつき 1 件で、ウィザードの途中保存と完了後の履歴を兼ねる（schema §5.1）

<details>
<summary><strong>Table Definition</strong></summary>

```sql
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
)
```

</details>

## Columns

| Name | Type | Default | Nullable | Children | Parents | Comment |
| ---- | ---- | ------- | -------- | -------- | ------- | ------- |
| id | INTEGER |  | false | [settlement_balances](settlement_balances.md) [settlement_cost_lines](settlement_cost_lines.md) [settlement_transfers](settlement_transfers.md) [settlement_unreflected_costs](settlement_unreflected_costs.md) |  |  |
| cycle_id | INTEGER |  | false |  | [cycles](cycles.md) | 締めるサイクル |
| status | TEXT |  | false |  |  | 状態（draft は途中保存、completed は完了） |
| current_step | INTEGER |  | false |  |  | 再開するステップ［要件 §5.3］ |
| salary | INTEGER |  | true |  |  | ステップ1 の給料 |
| extra_income | INTEGER | 0 | false |  |  | 臨時収入［要件 §5.3-1］ |
| extra_income_memo | TEXT |  | true |  |  | 臨時収入のメモ |
| balances_change_count | INTEGER |  | true |  |  | ステップ3 で残高を入れた時点の支出の変更回数。NULL は残高が未入力（schema §4.4） |
| next_variable_budget | INTEGER |  | true |  |  | 次のサイクルの変動費の枠（確定時の写し） |
| net_balance | INTEGER |  | true |  |  | 計算結果：正味残高 |
| charged_cost_total | INTEGER |  | true |  |  | 計算結果：期間中に引き落とされた定期支出 |
| previous_outflow | INTEGER |  | true |  |  | 計算結果：前回の外への振替 |
| expected_net_balance | INTEGER |  | true |  |  | 計算結果：見込みの正味残高 |
| unrecorded_amount | INTEGER |  | true |  |  | 計算結果：記録漏れ（負も許す）［要件 §6］ |
| flow_sweep | INTEGER |  | true |  |  | 計算結果：出入りから出したスイープ額 |
| main_required | INTEGER |  | true |  |  | 計算結果：メイン口座に必要な額 |
| total_sweep | INTEGER |  | true |  |  | 計算結果：総スイープ額（負は赤字） |
| debit_refill | INTEGER |  | true |  |  | 計算結果：デビットに移す額（負は余剰回収） |
| extra_repayment | INTEGER |  | true |  |  | 計算結果：追加返済額 |
| savings | INTEGER |  | true |  |  | 計算結果：貯金額 |
| started_at | TEXT |  | false |  |  | 下書きを作った時刻 |
| completed_at | TEXT |  | true |  |  | 精算を完了した時刻 |
| pay_month | INTEGER |  | true |  |  | 下書きを作った日の給料月（年×100＋月）。完了時に写す。暦の下限で求められないときは NULL［要件 §4 用語］ |

## Constraints

| Name | Type | Definition |
| ---- | ---- | ---------- |
| id | PRIMARY KEY | PRIMARY KEY (id) |
| - (Foreign key ID: 0) | FOREIGN KEY | FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE |
| - | CHECK | CHECK("settlements"."pay_month" IS NULL OR ("settlements"."status" = 'completed' AND typeof("settlements"."pay_month") = 'integer' AND "settlements"."pay_month" BETWEEN 190001 AND 999912 AND "settlements"."pay_month" % 100 BETWEEN 1 AND 12)) |
| - | CHECK | CHECK("settlements"."status" IN ('draft','completed')) |
| - | CHECK | CHECK(typeof("settlements"."current_step") = 'integer' AND "settlements"."current_step" BETWEEN 1 AND 5) |
| - | CHECK | CHECK(("settlements"."status" = 'completed' AND "settlements"."salary" IS NOT NULL AND "settlements"."balances_change_count" IS NOT NULL AND "settlements"."next_variable_budget" IS NOT NULL AND "settlements"."net_balance" IS NOT NULL AND "settlements"."charged_cost_total" IS NOT NULL AND "settlements"."previous_outflow" IS NOT NULL AND "settlements"."expected_net_balance" IS NOT NULL AND "settlements"."unrecorded_amount" IS NOT NULL AND "settlements"."flow_sweep" IS NOT NULL AND "settlements"."main_required" IS NOT NULL AND "settlements"."total_sweep" IS NOT NULL AND "settlements"."debit_refill" IS NOT NULL AND "settlements"."extra_repayment" IS NOT NULL AND "settlements"."savings" IS NOT NULL AND "settlements"."completed_at" IS NOT NULL) OR ("settlements"."status" = 'draft' AND "settlements"."next_variable_budget" IS NULL AND "settlements"."net_balance" IS NULL AND "settlements"."charged_cost_total" IS NULL AND "settlements"."previous_outflow" IS NULL AND "settlements"."expected_net_balance" IS NULL AND "settlements"."unrecorded_amount" IS NULL AND "settlements"."flow_sweep" IS NULL AND "settlements"."main_required" IS NULL AND "settlements"."total_sweep" IS NULL AND "settlements"."debit_refill" IS NULL AND "settlements"."extra_repayment" IS NULL AND "settlements"."savings" IS NULL AND "settlements"."completed_at" IS NULL)) |
| - | CHECK | CHECK(("settlements"."salary" IS NULL OR (typeof("settlements"."salary") = 'integer' AND "settlements"."salary" BETWEEN 0 AND 100000000)) AND ("settlements"."extra_income" IS NULL OR (typeof("settlements"."extra_income") = 'integer' AND "settlements"."extra_income" BETWEEN 0 AND 100000000))) |
| - | CHECK | CHECK(("settlements"."balances_change_count" IS NULL OR (typeof("settlements"."balances_change_count") = 'integer' AND "settlements"."balances_change_count" >= 0)) AND ("settlements"."next_variable_budget" IS NULL OR (typeof("settlements"."next_variable_budget") = 'integer' AND "settlements"."next_variable_budget" >= 0)) AND ("settlements"."charged_cost_total" IS NULL OR (typeof("settlements"."charged_cost_total") = 'integer' AND "settlements"."charged_cost_total" >= 0)) AND ("settlements"."main_required" IS NULL OR (typeof("settlements"."main_required") = 'integer' AND "settlements"."main_required" >= 0)) AND ("settlements"."extra_repayment" IS NULL OR (typeof("settlements"."extra_repayment") = 'integer' AND "settlements"."extra_repayment" >= 0)) AND ("settlements"."savings" IS NULL OR (typeof("settlements"."savings") = 'integer' AND "settlements"."savings" >= 0))) |
| - | CHECK | CHECK(("settlements"."net_balance" IS NULL OR typeof("settlements"."net_balance") = 'integer') AND ("settlements"."previous_outflow" IS NULL OR typeof("settlements"."previous_outflow") = 'integer') AND ("settlements"."expected_net_balance" IS NULL OR typeof("settlements"."expected_net_balance") = 'integer') AND ("settlements"."unrecorded_amount" IS NULL OR typeof("settlements"."unrecorded_amount") = 'integer') AND ("settlements"."flow_sweep" IS NULL OR typeof("settlements"."flow_sweep") = 'integer') AND ("settlements"."total_sweep" IS NULL OR typeof("settlements"."total_sweep") = 'integer') AND ("settlements"."debit_refill" IS NULL OR typeof("settlements"."debit_refill") = 'integer')) |

## Indexes

| Name | Definition |
| ---- | ---------- |
| settlements_cycle_id_unique | CREATE UNIQUE INDEX `settlements_cycle_id_unique` ON `settlements` (`cycle_id`) |

## Triggers

| Name | Definition |
| ---- | ---------- |
| verify_settlement_completion | CREATE TRIGGER `verify_settlement_completion` BEFORE UPDATE OF `status` ON `settlements`<br />WHEN OLD.`status` = 'draft' AND NEW.`status` = 'completed'<br />  AND NEW.`balances_change_count` IS NOT (<br />    SELECT `expense_change_count` FROM `cycles` WHERE `id` = NEW.`cycle_id`<br />  )<br />BEGIN<br />  SELECT RAISE(ABORT, 'settlement completion conflict');<br />END |

## Relations

```mermaid
erDiagram

"settlement_balances" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_cost_lines" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_transfers" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_unreflected_costs" |o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlements" }o--|| "cycles" : "FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"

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
"settlement_balances" {
  INTEGER id
  INTEGER settlement_id FK
  TEXT place
  INTEGER card_id FK
  TEXT name
  INTEGER amount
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
  INTEGER interval_months
  INTEGER renewal_year
}
"settlement_transfers" {
  INTEGER id
  INTEGER settlement_id FK
  TEXT kind
  TEXT label
  INTEGER amount
  TEXT checked_at
  INTEGER sort_order
}
"settlement_unreflected_costs" {
  INTEGER settlement_id PK
  INTEGER recurring_cost_id PK
}
"cycles" {
  INTEGER id
  TEXT started_at
  INTEGER opening_net_balance
  INTEGER expense_change_count
  TEXT closed_at
  INTEGER reflection_started
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
