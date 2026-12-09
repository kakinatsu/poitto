// D1 のテーブル定義（docs/schema.md）。段階 3 では、縦串に要る 5 つのテーブルだけを置く。
// 精算と通知のテーブル（schema §5・§6）は、使う段階で、テーブルを足すだけのマイグレーションとして加える。
// CHECK は Drizzle の enum では作られないので、check() で書く（schema §1.5）。
// トリガー（schema §4.4・§4.5）は Drizzle が生成しないので、migrations/ に SQL で書く。
import { sql } from "drizzle-orm";
import {
  type AnySQLiteColumn,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const categories = sqliteTable(
  "categories",
  {
    id: integer("id").primaryKey(),
    name: text("name").notNull().unique(),
    defaultPaymentKind: text("default_payment_kind", { enum: ["debit", "external"] }).notNull(),
    cycleLimit: integer("cycle_limit"),
    countsTowardDailyCap: integer("counts_toward_daily_cap").notNull(),
    sortOrder: integer("sort_order").notNull(),
    archivedAt: text("archived_at"),
  },
  (t) => [
    check("categories_name_check", sql`length(trim(${t.name})) > 0`),
    check(
      "categories_default_payment_kind_check",
      sql`${t.defaultPaymentKind} IN ('debit','external')`,
    ),
    check(
      "categories_cycle_limit_check",
      sql`${t.cycleLimit} IS NULL OR ${t.cycleLimit} BETWEEN 0 AND 100000000`,
    ),
    check("categories_counts_toward_daily_cap_check", sql`${t.countsTowardDailyCap} IN (0,1)`),
  ],
);

export const settings = sqliteTable(
  "settings",
  {
    id: integer("id").primaryKey(),
    defaultSalary: integer("default_salary").notNull(),
    variableBudget: integer("variable_budget").notNull(),
    dailyCapAmount: integer("daily_cap_amount"),
    payday: integer("payday").notNull(),
    reminderOffsetDays: integer("reminder_offset_days").notNull(),
    pushEnabled: integer("push_enabled").notNull(),
    externalPaymentLabel: text("external_payment_label").notNull(),
    shortcutDefaultCategoryId: integer("shortcut_default_category_id").references(
      (): AnySQLiteColumn => categories.id,
    ),
    sweepRule: text("sweep_rule", { enum: ["savings_only", "fixed", "ratio"] }).notNull(),
    sweepRepayLabel: text("sweep_repay_label"),
    sweepRepayFixed: integer("sweep_repay_fixed"),
    sweepRepayRatioBp: integer("sweep_repay_ratio_bp"),
    /**
     * カテゴリの一覧の版。一覧を書き換えるたびに 1 増やす。
     * 確かめた一覧と書き込むときの一覧が同じかを、トリガー（migrations/0001_triggers.sql）で照合する
     */
    categoryRevision: integer("category_revision").notNull().default(0),
    recurringCostRevision: integer("recurring_cost_revision").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    check("settings_id_check", sql`${t.id} = 1`),
    check("settings_category_revision_check", sql`${t.categoryRevision} >= 0`),
    check("settings_default_salary_check", sql`${t.defaultSalary} BETWEEN 0 AND 100000000`),
    check("settings_variable_budget_check", sql`${t.variableBudget} BETWEEN 0 AND 100000000`),
    check(
      "settings_daily_cap_amount_check",
      sql`${t.dailyCapAmount} IS NULL OR ${t.dailyCapAmount} BETWEEN 0 AND 100000000`,
    ),
    check("settings_payday_check", sql`${t.payday} BETWEEN 1 AND 31`),
    check("settings_reminder_offset_days_check", sql`${t.reminderOffsetDays} BETWEEN 0 AND 27`),
    check("settings_push_enabled_check", sql`${t.pushEnabled} IN (0,1)`),
    check(
      "settings_external_payment_label_check",
      sql`length(trim(${t.externalPaymentLabel})) > 0`,
    ),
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
        OR (${t.sweepRule} = 'fixed' AND ${t.sweepRepayLabel} IS NOT NULL AND length(trim(${t.sweepRepayLabel})) > 0 AND ${t.sweepRepayFixed} IS NOT NULL AND ${t.sweepRepayRatioBp} IS NULL)
        OR (${t.sweepRule} = 'ratio' AND ${t.sweepRepayLabel} IS NOT NULL AND length(trim(${t.sweepRepayLabel})) > 0 AND ${t.sweepRepayRatioBp} IS NOT NULL AND ${t.sweepRepayFixed} IS NULL)`,
    ),
  ],
);

export const cycles = sqliteTable(
  "cycles",
  {
    id: integer("id").primaryKey(),
    startedAt: text("started_at").notNull(),
    debitOpeningBalance: integer("debit_opening_balance").notNull(),
    variableBudget: integer("variable_budget").notNull(),
    debitChangeCount: integer("debit_change_count").notNull().default(0),
    closedAt: text("closed_at"),
  },
  (t) => [
    check(
      "cycles_debit_opening_balance_check",
      sql`${t.debitOpeningBalance} BETWEEN 0 AND 100000000`,
    ),
    check("cycles_variable_budget_check", sql`${t.variableBudget} BETWEEN 0 AND 100000000`),
    // 開いているサイクルは常に 1 件（schema §4.1）
    uniqueIndex("cycles_one_open").on(sql`(1)`).where(sql`${t.closedAt} IS NULL`),
  ],
);

export const expenses = sqliteTable(
  "expenses",
  {
    id: integer("id").primaryKey(),
    cycleId: integer("cycle_id")
      .notNull()
      .references(() => cycles.id),
    occurredOn: text("occurred_on").notNull(),
    amount: integer("amount").notNull(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    paymentKind: text("payment_kind", { enum: ["debit", "external"] }).notNull(),
    memo: text("memo"),
    source: text("source", { enum: ["web", "shortcut"] }).notNull(),
    clientRequestId: text("client_request_id").unique(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    check("expenses_amount_check", sql`${t.amount} BETWEEN 1 AND 100000000`),
    check("expenses_payment_kind_check", sql`${t.paymentKind} IN ('debit','external')`),
    check("expenses_source_check", sql`${t.source} IN ('web','shortcut')`),
    index("expenses_cycle_payment").on(t.cycleId, t.paymentKind),
    index("expenses_occurred_on").on(t.occurredOn),
    index("expenses_category").on(t.categoryId),
  ],
);

export const debitTopUps = sqliteTable(
  "debit_top_ups",
  {
    id: integer("id").primaryKey(),
    cycleId: integer("cycle_id")
      .notNull()
      .references(() => cycles.id),
    occurredOn: text("occurred_on").notNull(),
    amount: integer("amount").notNull(),
    memo: text("memo"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    check("debit_top_ups_amount_check", sql`${t.amount} BETWEEN 1 AND 100000000`),
    index("debit_top_ups_cycle").on(t.cycleId),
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
    sortOrder: integer("sort_order").notNull(),
    archivedAt: text("archived_at"),
  },
  (t) => [
    check("recurring_costs_name_check", sql`length(CAST(trim(${t.name}) AS BLOB)) > 0`),
    check(
      "recurring_costs_group_check",
      sql`${t.costGroup} IN ('living','subscription','debt_minimum','other')`,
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
      "recurring_costs_kind_columns_check",
      sql`(${t.kind} = 'fixed' AND ${t.amount} IS NOT NULL AND ${t.renewalMonth} IS NULL)
        OR (${t.kind} = 'annual_reserve' AND ${t.amount} IS NOT NULL AND ${t.amount} >= 1 AND ${t.renewalMonth} IS NOT NULL)
        OR (${t.kind} IN ('variable','occasional') AND ${t.renewalMonth} IS NULL)`,
    ),
  ],
);
