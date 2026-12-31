# poitto

## Tables

| Name | Columns | Comment | Type |
| ---- | ------- | ------- | ---- |
| [budget_boxes](budget_boxes.md) | 5 | 予算の枠（例：昼ごはん・それ以外）（schema §3.2） | table |
| [cards](cards.md) | 4 | クレジットカード（schema §3.5） | table |
| [categories](categories.md) | 5 | 支出カテゴリ（schema §3.3） | table |
| [cycle_budget_boxes](cycle_budget_boxes.md) | 5 | サイクルの開始時に写した、予算の枠ごとの額（schema §4.2） | table |
| [cycles](cycles.md) | 6 | 精算サイクル。closed_at が NULL の行が今のサイクル（schema §4.1） | table |
| [expenses](expenses.md) | 12 | 支出（schema §4.3） | table |
| [push_subscriptions](push_subscriptions.md) | 5 | Web Push の購読。端末ごとに 1 行（schema §6.1） | table |
| [recurring_costs](recurring_costs.md) | 11 | 定期支出マスタ（家賃・光熱費・サブスク・年払い積立・最低返済額）（schema §3.4） | table |
| [reflection_deliveries](reflection_deliveries.md) | 3 | 振り返り通知の配信記録。サイクルと購読の組ごとに 1 行（schema §6.2） | table |
| [settings](settings.md) | 15 | 単一行の全体設定（schema §3.1）。行がない状態は未セットアップ | table |
| [settlement_balances](settlement_balances.md) | 6 | 精算のステップ3 で写した残高。場所ごとに 1 行（schema §5.3） | table |
| [settlement_cost_lines](settlement_cost_lines.md) | 16 | 精算のステップ2 で確認・修正した定期支出と臨時固定費の行（schema §5.2） | table |
| [settlement_transfers](settlement_transfers.md) | 7 | 精算の完了時に作る振替のチェックリスト（schema §5.4） | table |
| [settlements](settlements.md) | 23 | 精算。1 サイクルにつき 1 件で、ウィザードの途中保存と完了後の履歴を兼ねる（schema §5.1） | table |
| [settlement_unreflected_costs](settlement_unreflected_costs.md) | 2 | 精算のステップ3 で「写した残高にまだ反映されていない」と選んだ定期支出。項目ごとに 1 行 | table |

## Relations

```mermaid
erDiagram

"categories" }o--|| "budget_boxes" : "FOREIGN KEY (budget_box_id) REFERENCES budget_boxes (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"cycle_budget_boxes" |o--|| "budget_boxes" : "FOREIGN KEY (budget_box_id) REFERENCES budget_boxes (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"cycle_budget_boxes" |o--|| "cycles" : "FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"expenses" }o--|| "categories" : "FOREIGN KEY (category_id) REFERENCES categories (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"expenses" }o--|| "cycles" : "FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"reflection_deliveries" |o--|| "push_subscriptions" : "FOREIGN KEY (subscription_id) REFERENCES push_subscriptions (id) ON UPDATE NO ACTION ON DELETE CASCADE MATCH NONE"
"reflection_deliveries" |o--|| "cycles" : "FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE CASCADE MATCH NONE"
"settings" }o--o| "categories" : "FOREIGN KEY (shortcut_default_category_id) REFERENCES categories (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_balances" }o--o| "cards" : "FOREIGN KEY (card_id) REFERENCES cards (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_balances" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_cost_lines" }o--o| "recurring_costs" : "FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_cost_lines" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_transfers" }o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlements" }o--|| "cycles" : "FOREIGN KEY (cycle_id) REFERENCES cycles (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_unreflected_costs" |o--|| "recurring_costs" : "FOREIGN KEY (recurring_cost_id) REFERENCES recurring_costs (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"
"settlement_unreflected_costs" |o--|| "settlements" : "FOREIGN KEY (settlement_id) REFERENCES settlements (id) ON UPDATE NO ACTION ON DELETE RESTRICT MATCH NONE"

"budget_boxes" {
  INTEGER id
  TEXT name
  TEXT kind
  INTEGER amount
  INTEGER sort_order
}
"cards" {
  INTEGER id
  TEXT name
  INTEGER sort_order
  TEXT archived_at
}
"categories" {
  INTEGER id
  TEXT name
  INTEGER budget_box_id FK
  INTEGER sort_order
  TEXT archived_at
}
"cycle_budget_boxes" {
  INTEGER cycle_id PK
  INTEGER budget_box_id PK
  TEXT kind
  INTEGER daily_amount
  INTEGER cycle_amount
}
"cycles" {
  INTEGER id
  TEXT started_at
  INTEGER opening_net_balance
  INTEGER expense_change_count
  TEXT closed_at
  INTEGER reflection_started
}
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
"push_subscriptions" {
  INTEGER id
  TEXT endpoint
  TEXT p256dh
  TEXT auth
  TEXT created_at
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
"reflection_deliveries" {
  INTEGER cycle_id PK
  INTEGER subscription_id PK
  INTEGER claimed
}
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
"settlement_unreflected_costs" {
  INTEGER settlement_id PK
  INTEGER recurring_cost_id PK
}
```

---

> Generated by [tbls](https://github.com/k1LoW/tbls)
