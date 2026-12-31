// D1 のテーブル定義（docs/schema.md）。14 テーブルすべてを定義する。
// CHECK は Drizzle の enum では作られないので、check() で書く（schema §1.5）。
// トリガー（schema §4.4・§4.5）は Drizzle が生成しないので、migrations/ に SQL で書く。
import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const budgetBoxes = sqliteTable(
  "budget_boxes",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull().unique(),
    kind: text("kind", { enum: ["weekday", "period"] }).notNull(),
    amount: integer("amount").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [
    check("budget_boxes_name_check", sql`length(CAST(trim(${t.name}) AS BLOB)) > 0`),
    check("budget_boxes_kind_check", sql`${t.kind} IN ('weekday','period')`),
    check(
      "budget_boxes_amount_check",
      sql`typeof(${t.amount}) = 'integer' AND ${t.amount} BETWEEN 0 AND 100000000`,
    ),
  ],
);

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull().unique(),
    budgetBoxId: integer("budget_box_id")
      .notNull()
      .references(() => budgetBoxes.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull(),
    archivedAt: text("archived_at"),
  },
  (t) => [
    check("categories_name_check", sql`length(CAST(trim(${t.name}) AS BLOB)) > 0`),
    index("categories_budget_box").on(t.budgetBoxId),
  ],
);

export const settings = sqliteTable(
  "settings",
  {
    id: integer("id").primaryKey(),
    defaultSalary: integer("default_salary").notNull(),
    payday: integer("payday").notNull(),
    reminderOffsetDays: integer("reminder_offset_days").notNull(),
    pushEnabled: integer("push_enabled").notNull(),
    shortcutDefaultCategoryId: integer("shortcut_default_category_id").references(
      (): AnySQLiteColumn => categories.id,
      { onDelete: "restrict" },
    ),
    sweepRule: text("sweep_rule", { enum: ["savings_only", "fixed", "ratio"] }).notNull(),
    sweepRepayLabel: text("sweep_repay_label"),
    sweepRepayFixed: integer("sweep_repay_fixed"),
    sweepRepayRatioBp: integer("sweep_repay_ratio_bp"),
    /**
     * マスタ一覧の版。一覧を書き換えるたびに 1 増やす。
     * 確かめた一覧と書き込むときの一覧が同じかを、トリガー（migrations/0001_net_balance_triggers.sql）で照合する
     */
    budgetBoxRevision: integer("budget_box_revision").notNull().default(0),
    categoryRevision: integer("category_revision").notNull().default(0),
    recurringCostRevision: integer("recurring_cost_revision").notNull().default(0),
    cardRevision: integer("card_revision").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    check("settings_id_check", sql`${t.id} = 1`),
    check("settings_budget_box_revision_check", sql`${t.budgetBoxRevision} >= 0`),
    check("settings_category_revision_check", sql`${t.categoryRevision} >= 0`),
    check("settings_recurring_cost_revision_check", sql`${t.recurringCostRevision} >= 0`),
    check("settings_card_revision_check", sql`${t.cardRevision} >= 0`),
    check("settings_default_salary_check", sql`${t.defaultSalary} BETWEEN 0 AND 100000000`),
    check("settings_payday_check", sql`${t.payday} BETWEEN 1 AND 31`),
    check("settings_reminder_offset_days_check", sql`${t.reminderOffsetDays} BETWEEN 0 AND 27`),
    check("settings_push_enabled_check", sql`${t.pushEnabled} IN (0,1)`),
    check("settings_sweep_rule_check", sql`${t.sweepRule} IN ('savings_only','fixed','ratio')`),
    check(
      "settings_sweep_repay_fixed_check",
      sql`${t.sweepRepayFixed} IS NULL OR ${t.sweepRepayFixed} BETWEEN 1 AND 100000000`,
    ),
    check(
      "settings_sweep_repay_ratio_bp_check",
      sql`${t.sweepRepayRatioBp} IS NULL OR ${t.sweepRepayRatioBp} BETWEEN 0 AND 10000`,
    ),
    // 配分ルールごとに、返済の 3 列の組み合わせを強制する（schema §3.1）
    check(
      "settings_sweep_rule_columns_check",
      sql`(${t.sweepRule} = 'savings_only' AND ${t.sweepRepayLabel} IS NULL AND ${t.sweepRepayFixed} IS NULL AND ${t.sweepRepayRatioBp} IS NULL)
        OR (${t.sweepRule} = 'fixed' AND ${t.sweepRepayLabel} IS NOT NULL AND length(CAST(trim(${t.sweepRepayLabel}) AS BLOB)) > 0 AND ${t.sweepRepayFixed} IS NOT NULL AND ${t.sweepRepayRatioBp} IS NULL)
        OR (${t.sweepRule} = 'ratio' AND ${t.sweepRepayLabel} IS NOT NULL AND length(CAST(trim(${t.sweepRepayLabel}) AS BLOB)) > 0 AND ${t.sweepRepayFixed} IS NULL AND ${t.sweepRepayRatioBp} IS NOT NULL)`,
    ),
  ],
);

export const recurringCosts = sqliteTable(
  "recurring_costs",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull(),
    costGroup: text("cost_group", {
      enum: ["living", "subscription", "debt_minimum", "other"],
    }).notNull(),
    kind: text("kind", { enum: ["fixed", "annual_reserve", "variable", "occasional"] }).notNull(),
    amount: integer("amount"),
    renewalMonth: integer("renewal_month"),
    chargeDay: integer("charge_day").notNull(),
    sortOrder: integer("sort_order").notNull(),
    archivedAt: text("archived_at"),
    intervalMonths: integer("interval_months").notNull().default(12),
    renewalYear: integer("renewal_year"),
  },
  (t) => [
    check("recurring_costs_name_check", sql`length(CAST(trim(${t.name}) AS BLOB)) > 0`),
    check(
      "recurring_costs_group_check",
      sql`${t.costGroup} IN ('living','subscription','debt_minimum','other')`,
    ),
    check(
      "recurring_costs_kind_check",
      sql`${t.kind} IN ('fixed','annual_reserve','variable','occasional')`,
    ),
    check(
      "recurring_costs_amount_check",
      sql`${t.amount} IS NULL OR (typeof(${t.amount}) = 'integer' AND ${t.amount} BETWEEN 0 AND 100000000)`,
    ),
    check(
      "recurring_costs_renewal_month_check",
      sql`${t.renewalMonth} IS NULL OR (typeof(${t.renewalMonth}) = 'integer' AND ${t.renewalMonth} BETWEEN 1 AND 12)`,
    ),
    check(
      "recurring_costs_charge_day_check",
      sql`typeof(${t.chargeDay}) = 'integer' AND ${t.chargeDay} BETWEEN 1 AND 31`,
    ),
    check(
      "recurring_costs_kind_columns_check",
      sql`(${t.kind} = 'fixed' AND ${t.amount} IS NOT NULL AND ${t.renewalMonth} IS NULL)
        OR (${t.kind} = 'annual_reserve' AND ${t.amount} IS NOT NULL AND ${t.amount} >= 1 AND ${t.renewalMonth} IS NOT NULL)
        OR (${t.kind} IN ('variable','occasional') AND ${t.renewalMonth} IS NULL)`,
    ),
    check(
      "recurring_costs_interval_months_check",
      sql`typeof(${t.intervalMonths}) = 'integer' AND ${t.intervalMonths} BETWEEN 2 AND 60 AND (${t.kind} = 'annual_reserve' OR ${t.intervalMonths} = 12)`,
    ),
    check(
      "recurring_costs_renewal_year_check",
      sql`(${t.renewalYear} IS NULL AND ${t.intervalMonths} IN (2, 3, 4, 6, 12)) OR (${t.renewalYear} IS NOT NULL AND ${t.kind} = 'annual_reserve' AND ${t.intervalMonths} NOT IN (2, 3, 4, 6, 12) AND typeof(${t.renewalYear}) = 'integer' AND ${t.renewalYear} BETWEEN 1900 AND 9999)`,
    ),
  ],
);

export const cards = sqliteTable(
  "cards",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull().unique(),
    sortOrder: integer("sort_order").notNull(),
    archivedAt: text("archived_at"),
  },
  (t) => [check("cards_name_check", sql`length(CAST(trim(${t.name}) AS BLOB)) > 0`)],
);

export const cycles = sqliteTable(
  "cycles",
  {
    id: integer("id").primaryKey(),
    startedAt: text("started_at").notNull(),
    openingNetBalance: integer("opening_net_balance").notNull(),
    expenseChangeCount: integer("expense_change_count").notNull().default(0),
    closedAt: text("closed_at"),
    reflectionStarted: integer("reflection_started").notNull().default(0),
  },
  (t) => [
    check("cycles_opening_net_balance_check", sql`typeof(${t.openingNetBalance}) = 'integer'`),
    check(
      "cycles_expense_change_count_check",
      sql`typeof(${t.expenseChangeCount}) = 'integer' AND ${t.expenseChangeCount} >= 0`,
    ),
    check("cycles_reflection_started_check", sql`${t.reflectionStarted} IN (0,1)`),
    // 開いているサイクルは常に 1 件（schema §4.1）
    uniqueIndex("cycles_single_open").on(sql`(1)`).where(sql`${t.closedAt} IS NULL`),
  ],
);

export const cycleBudgetBoxes = sqliteTable(
  "cycle_budget_boxes",
  {
    cycleId: integer("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "restrict" }),
    budgetBoxId: integer("budget_box_id")
      .notNull()
      .references(() => budgetBoxes.id, { onDelete: "restrict" }),
    kind: text("kind", { enum: ["weekday", "period"] }).notNull(),
    dailyAmount: integer("daily_amount"),
    cycleAmount: integer("cycle_amount").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.cycleId, t.budgetBoxId] }),
    index("cycle_budget_boxes_budget_box").on(t.budgetBoxId),
    check("cycle_budget_boxes_kind_check", sql`${t.kind} IN ('weekday','period')`),
    check(
      "cycle_budget_boxes_daily_amount_check",
      sql`${t.dailyAmount} IS NULL OR (typeof(${t.dailyAmount}) = 'integer' AND ${t.dailyAmount} BETWEEN 0 AND 100000000)`,
    ),
    check(
      "cycle_budget_boxes_cycle_amount_check",
      sql`typeof(${t.cycleAmount}) = 'integer' AND ${t.cycleAmount} >= 0`,
    ),
    check(
      "cycle_budget_boxes_kind_columns_check",
      sql`(${t.kind} = 'weekday' AND ${t.dailyAmount} IS NOT NULL) OR (${t.kind} = 'period' AND ${t.dailyAmount} IS NULL)`,
    ),
  ],
);

export const expenses = sqliteTable(
  "expenses",
  {
    id: integer("id").primaryKey(),
    cycleId: integer("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "restrict" }),
    occurredOn: text("occurred_on").notNull(),
    amount: integer("amount").notNull(),
    pointsUsed: integer("points_used").notNull().default(0),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    memo: text("memo"),
    fromSavings: integer("from_savings").notNull().default(0),
    source: text("source", { enum: ["web", "shortcut"] }).notNull(),
    clientRequestId: text("client_request_id").unique(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    check(
      "expenses_amount_check",
      sql`typeof(${t.amount}) = 'integer' AND ${t.amount} BETWEEN 0 AND 100000000`,
    ),
    check(
      "expenses_points_used_check",
      sql`typeof(${t.pointsUsed}) = 'integer' AND ${t.pointsUsed} BETWEEN 0 AND 100000000`,
    ),
    check("expenses_spent_check", sql`${t.amount} + ${t.pointsUsed} >= 1`),
    check("expenses_from_savings_check", sql`${t.fromSavings} IN (0,1)`),
    check("expenses_source_check", sql`${t.source} IN ('web','shortcut')`),
    index("expenses_cycle_category").on(t.cycleId, t.categoryId),
    index("expenses_occurred_on").on(t.occurredOn),
    index("expenses_category").on(t.categoryId),
  ],
);

export const settlements = sqliteTable(
  "settlements",
  {
    id: integer("id").primaryKey(),
    cycleId: integer("cycle_id")
      .notNull()
      .unique()
      .references(() => cycles.id, { onDelete: "restrict" }),
    status: text("status", { enum: ["draft", "completed"] }).notNull(),
    currentStep: integer("current_step").notNull(),
    salary: integer("salary"),
    extraIncome: integer("extra_income").notNull().default(0),
    extraIncomeMemo: text("extra_income_memo"),
    balancesChangeCount: integer("balances_change_count"),
    nextVariableBudget: integer("next_variable_budget"),
    netBalance: integer("net_balance"),
    chargedCostTotal: integer("charged_cost_total"),
    previousOutflow: integer("previous_outflow"),
    expectedNetBalance: integer("expected_net_balance"),
    unrecordedAmount: integer("unrecorded_amount"),
    flowSweep: integer("flow_sweep"),
    mainRequired: integer("main_required"),
    totalSweep: integer("total_sweep"),
    debitRefill: integer("debit_refill"),
    extraRepayment: integer("extra_repayment"),
    savings: integer("savings"),
    startedAt: text("started_at").notNull(),
    completedAt: text("completed_at"),
    payMonth: integer("pay_month"),
  },
  (t) => {
    const output = [
      t.nextVariableBudget,
      t.netBalance,
      t.chargedCostTotal,
      t.previousOutflow,
      t.expectedNetBalance,
      t.unrecordedAmount,
      t.flowSweep,
      t.mainRequired,
      t.totalSweep,
      t.debitRefill,
      t.extraRepayment,
      t.savings,
      t.completedAt,
    ];
    const input = [t.salary, t.balancesChangeCount];
    const required = sql.join(
      [...input, ...output].map((c) => sql`${c} IS NOT NULL`),
      sql` AND `,
    );
    const empty = sql.join(
      output.map((c) => sql`${c} IS NULL`),
      sql` AND `,
    );
    const nonNegative = [
      t.balancesChangeCount,
      t.nextVariableBudget,
      t.chargedCostTotal,
      t.mainRequired,
      t.extraRepayment,
      t.savings,
    ];
    const signedResults = [
      t.netBalance,
      t.previousOutflow,
      t.expectedNetBalance,
      t.unrecordedAmount,
      t.flowSweep,
      t.totalSweep,
      t.debitRefill,
    ];
    return [
      check(
        "settlements_pay_month_check",
        sql`${t.payMonth} IS NULL OR (${t.status} = 'completed' AND typeof(${t.payMonth}) = 'integer' AND ${t.payMonth} BETWEEN 190001 AND 999912 AND ${t.payMonth} % 100 BETWEEN 1 AND 12)`,
      ),
      check("settlements_status_check", sql`${t.status} IN ('draft','completed')`),
      check(
        "settlements_current_step_check",
        sql`typeof(${t.currentStep}) = 'integer' AND ${t.currentStep} BETWEEN 1 AND 5`,
      ),
      check(
        "settlements_status_columns_check",
        sql`(${t.status} = 'completed' AND ${required}) OR (${t.status} = 'draft' AND ${empty})`,
      ),
      check(
        "settlements_input_amounts_check",
        sql.join(
          [t.salary, t.extraIncome].map(
            (c) =>
              sql`(${c} IS NULL OR (typeof(${c}) = 'integer' AND ${c} BETWEEN 0 AND 100000000))`,
          ),
          sql` AND `,
        ),
      ),
      check(
        "settlements_non_negative_check",
        sql.join(
          nonNegative.map((c) => sql`(${c} IS NULL OR (typeof(${c}) = 'integer' AND ${c} >= 0))`),
          sql` AND `,
        ),
      ),
      check(
        "settlements_signed_integers_check",
        sql.join(
          signedResults.map((c) => sql`(${c} IS NULL OR typeof(${c}) = 'integer')`),
          sql` AND `,
        ),
      ),
    ];
  },
);

export const settlementCostLines = sqliteTable(
  "settlement_cost_lines",
  {
    id: integer("id").primaryKey(),
    settlementId: integer("settlement_id")
      .notNull()
      .references(() => settlements.id, { onDelete: "restrict" }),
    source: text("source", { enum: ["recurring_cost", "adhoc"] }).notNull(),
    recurringCostId: integer("recurring_cost_id").references(() => recurringCosts.id, {
      onDelete: "restrict",
    }),
    ruleKind: text("rule_kind", { enum: ["fixed", "annual_reserve", "variable", "occasional"] }),
    costGroup: text("cost_group", { enum: ["living", "subscription", "debt_minimum", "other"] }),
    name: text("name").notNull(),
    chargeDay: integer("charge_day"),
    renewalMonth: integer("renewal_month"),
    annualAmount: integer("annual_amount"),
    amount: integer("amount"),
    confirmed: integer("confirmed").notNull(),
    edited: integer("edited").notNull().default(0),
    sortOrder: integer("sort_order").notNull(),
    intervalMonths: integer("interval_months").notNull().default(12),
    renewalYear: integer("renewal_year"),
  },
  (t) => [
    check("settlement_cost_lines_source_check", sql`${t.source} IN ('recurring_cost','adhoc')`),
    check(
      "settlement_cost_lines_source_columns_check",
      sql`(${t.source} = 'recurring_cost'
        AND ${t.recurringCostId} IS NOT NULL
        AND ${t.ruleKind} IS NOT NULL AND ${t.ruleKind} IN ('fixed','annual_reserve','variable','occasional')
        AND ${t.costGroup} IS NOT NULL AND ${t.costGroup} IN ('living','subscription','debt_minimum','other')
        AND ${t.chargeDay} IS NOT NULL AND typeof(${t.chargeDay}) = 'integer' AND ${t.chargeDay} BETWEEN 1 AND 31)
      OR (${t.source} = 'adhoc'
        AND ${t.recurringCostId} IS NULL
        AND ${t.ruleKind} IS NULL
        AND ${t.costGroup} IS NULL
        AND ${t.chargeDay} IS NULL)`,
    ),
    check(
      "settlement_cost_lines_annual_columns_check",
      sql`(${t.ruleKind} IS 'annual_reserve'
        AND ${t.renewalMonth} IS NOT NULL AND typeof(${t.renewalMonth}) = 'integer' AND ${t.renewalMonth} BETWEEN 1 AND 12
        AND ${t.annualAmount} IS NOT NULL AND typeof(${t.annualAmount}) = 'integer' AND ${t.annualAmount} BETWEEN 1 AND 100000000)
      OR (${t.ruleKind} IS NOT 'annual_reserve'
        AND ${t.renewalMonth} IS NULL
        AND ${t.annualAmount} IS NULL)`,
    ),
    check(
      "settlement_cost_lines_interval_months_check",
      sql`typeof(${t.intervalMonths}) = 'integer' AND ${t.intervalMonths} BETWEEN 2 AND 60 AND (${t.ruleKind} IS 'annual_reserve' OR ${t.intervalMonths} = 12)`,
    ),
    check(
      "settlement_cost_lines_renewal_year_check",
      sql`(${t.renewalYear} IS NULL AND ${t.intervalMonths} IN (2, 3, 4, 6, 12)) OR (${t.renewalYear} IS NOT NULL AND ${t.ruleKind} IS 'annual_reserve' AND ${t.intervalMonths} NOT IN (2, 3, 4, 6, 12) AND typeof(${t.renewalYear}) = 'integer' AND ${t.renewalYear} BETWEEN 1900 AND 9999)`,
    ),
    check(
      "settlement_cost_lines_amount_columns_check",
      sql`(${t.confirmed} = 1 AND ${t.amount} IS NOT NULL AND typeof(${t.amount}) = 'integer' AND ${t.amount} BETWEEN 0 AND 100000000)
      OR (${t.confirmed} = 0 AND ${t.amount} IS NULL AND ${t.edited} = 0 AND ${t.ruleKind} IS 'variable')`,
    ),
    check("settlement_cost_lines_edited_check", sql`${t.edited} IN (0,1)`),
    check("settlement_cost_lines_name_check", sql`length(CAST(trim(${t.name}) AS BLOB)) > 0`),
    index("settlement_cost_lines_settlement").on(t.settlementId),
    index("settlement_cost_lines_recurring_cost").on(t.recurringCostId),
    uniqueIndex("settlement_cost_lines_settlement_recurring_unique").on(
      t.settlementId,
      t.recurringCostId,
    ),
  ],
);

export const settlementBalances = sqliteTable(
  "settlement_balances",
  {
    id: integer("id").primaryKey(),
    settlementId: integer("settlement_id")
      .notNull()
      .references(() => settlements.id, { onDelete: "restrict" }),
    place: text("place", { enum: ["main", "debit", "suica", "paypay", "cash", "card"] }).notNull(),
    cardId: integer("card_id").references(() => cards.id, { onDelete: "restrict" }),
    name: text("name"),
    amount: integer("amount").notNull(),
  },
  (t) => [
    check(
      "settlement_balances_place_check",
      sql`${t.place} IN ('main','debit','suica','paypay','cash','card')`,
    ),
    check(
      "settlement_balances_amount_check",
      sql`typeof(${t.amount}) = 'integer' AND ${t.amount} BETWEEN 0 AND 100000000`,
    ),
    check(
      "settlement_balances_card_columns_check",
      sql`(${t.place} = 'card' AND ${t.cardId} IS NOT NULL AND ${t.name} IS NOT NULL AND length(CAST(trim(${t.name}) AS BLOB)) > 0)
      OR (${t.place} <> 'card' AND ${t.cardId} IS NULL AND ${t.name} IS NULL)`,
    ),
    index("settlement_balances_settlement").on(t.settlementId),
    index("settlement_balances_card").on(t.cardId),
    uniqueIndex("settlement_balances_place_unique")
      .on(t.settlementId, t.place)
      .where(sql`${t.place} <> 'card'`),
    uniqueIndex("settlement_balances_card_unique")
      .on(t.settlementId, t.cardId)
      .where(sql`${t.place} = 'card'`),
  ],
);

/** 精算の下書きで「写した残高にまだ反映されていない」と選ばれた定期支出。残高と一緒に書き直す */
export const settlementUnreflectedCosts = sqliteTable(
  "settlement_unreflected_costs",
  {
    settlementId: integer("settlement_id")
      .notNull()
      .references(() => settlements.id, { onDelete: "restrict" }),
    recurringCostId: integer("recurring_cost_id")
      .notNull()
      .references(() => recurringCosts.id, { onDelete: "restrict" }),
  },
  (t) => [
    primaryKey({ columns: [t.settlementId, t.recurringCostId] }),
    index("settlement_unreflected_costs_recurring_cost").on(t.recurringCostId),
  ],
);

export const settlementTransfers = sqliteTable(
  "settlement_transfers",
  {
    id: integer("id").primaryKey(),
    settlementId: integer("settlement_id")
      .notNull()
      .references(() => settlements.id, { onDelete: "restrict" }),
    kind: text("kind", {
      enum: ["debit_refill", "debit_return", "extra_repayment", "savings", "savings_withdrawal"],
    }).notNull(),
    label: text("label"),
    amount: integer("amount").notNull(),
    checkedAt: text("checked_at"),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [
    check(
      "settlement_transfers_kind_check",
      sql`${t.kind} IN ('debit_refill','debit_return','extra_repayment','savings','savings_withdrawal')`,
    ),
    check(
      "settlement_transfers_label_check",
      sql`(${t.kind} = 'extra_repayment' AND ${t.label} IS NOT NULL AND length(CAST(trim(${t.label}) AS BLOB)) > 0) OR (${t.kind} <> 'extra_repayment' AND ${t.label} IS NULL)`,
    ),
    check(
      "settlement_transfers_amount_check",
      sql`typeof(${t.amount}) = 'integer' AND ${t.amount} >= 1`,
    ),
    index("settlement_transfers_settlement").on(t.settlementId),
  ],
);

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  id: integer("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: text("created_at").notNull(),
});

export const reflectionDeliveries = sqliteTable(
  "reflection_deliveries",
  {
    cycleId: integer("cycle_id")
      .notNull()
      .references(() => cycles.id, { onDelete: "cascade" }),
    subscriptionId: integer("subscription_id")
      .notNull()
      .references(() => pushSubscriptions.id, { onDelete: "cascade" }),
    claimed: integer("claimed").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.cycleId, t.subscriptionId] })],
);
