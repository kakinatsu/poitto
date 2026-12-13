// ドメインの値を、contract の応答の形に詰め替える（coding-guide §4.2：ドメインの値をそのまま JSON にしない）

import type { Category as CategoryResponse } from "../contract/category";
import type { GetDashboardResponse } from "../contract/dashboard";
import type { Expense as ExpenseResponse } from "../contract/expense";
import type { RecurringCost as RecurringCostResponse } from "../contract/recurring-cost";
import type { GetSettingsResponse } from "../contract/settings";
import type { SetUpResponse } from "../contract/setup";
import type { Instant } from "../domain/calendar/instant";
import { PlainDate } from "../domain/calendar/plain-date";
import type { Category } from "../domain/category/category";
import type { Expense } from "../domain/expense/expense";
import {
  annualReserveInstallment,
  type RecurringCostEntry,
} from "../domain/recurring-cost/recurring-cost";
import type { Settings } from "../domain/settings/settings";
import type { SweepRule } from "../domain/settlement/sweep-rule";
import type { Dashboard } from "../usecase/dashboard/get-dashboard";
import type { SetupState } from "../usecase/ports";

const instant = (i: Instant): string => new Date(i).toISOString();
const date = (d: PlainDate): string => PlainDate.toIsoString(d);

export const sweepRuleResponse = (rule: SweepRule): GetSettingsResponse["sweepRule"] => {
  switch (rule.kind) {
    case "savings_only":
      return { kind: "savings_only" };
    case "fixed":
      return { kind: "fixed", label: rule.label, amount: rule.amount };
    case "ratio":
      return { kind: "ratio", label: rule.label, ratioBp: rule.ratio };
  }
};

export const settingsResponse = (s: Settings): GetSettingsResponse => ({
  payday: s.payday,
  reminderOffsetDays: s.reminderOffsetDays,
  defaultSalary: s.defaultSalary,
  variableBudget: s.variableBudget,
  dailyCapAmount: s.dailyCapAmount,
  pushEnabled: s.pushEnabled,
  externalPaymentLabel: s.externalPaymentLabel,
  shortcutDefaultCategoryId: s.shortcutDefaultCategoryId,
  sweepRule: sweepRuleResponse(s.sweepRule),
});

export const setUpResponse = (state: SetupState): SetUpResponse => ({
  settings: settingsResponse(state.settings),
  cycle: {
    id: state.cycle.id,
    startedAt: instant(state.cycle.startedAt),
    debitOpeningBalance: state.cycle.debitOpeningBalance,
    variableBudget: state.cycle.variableBudget,
  },
});

export const categoryResponse = (c: Category): CategoryResponse => ({
  id: c.id,
  name: c.name,
  defaultPaymentKind: c.defaultPaymentKind,
  cycleLimit: c.cycleLimit,
  countsTowardDailyCap: c.countsTowardDailyCap,
  archived: c.archivedAt !== null,
});

export const expenseResponse = (e: Expense): ExpenseResponse => ({
  id: e.id,
  createdAt: instant(e.createdAt),
  occurredOn: date(e.occurredOn),
  amount: e.amount,
  categoryId: e.categoryId,
  paymentKind: e.paymentKind,
  memo: e.memo,
  source: e.source,
});

export const dashboardResponse = (d: Dashboard): GetDashboardResponse => {
  const limits = new Map(d.categoryLimits.map((c) => [c.id, c.cycleLimit]));
  return {
    today: date(d.today),
    cycleStartedOn: date(d.cycleStartedOn),
    settlementTargetDate: date(d.settlementTargetDate),
    spendableRemaining: d.view.spendableRemaining,
    debitTheoreticalBalance: d.view.debitTheoreticalBalance,
    external: { label: d.externalPaymentLabel, total: d.view.externalTotal },
    categoryRemaining: d.view.categoryRemaining.map((c) => {
      const cycleLimit = limits.get(c.categoryId);
      if (cycleLimit === undefined) {
        // 残りは枠のあるカテゴリから計算しているので、枠が見つからないのはこのコードの誤り
        throw new Error(`個別枠が見つかりません（カテゴリ ${c.categoryId}）`);
      }
      return { categoryId: c.categoryId, cycleLimit, remaining: c.remaining, over: c.over };
    }),
    dailyCap:
      d.view.dailyCap === null || d.dailyCapAmount === null
        ? null
        : {
            amount: d.dailyCapAmount,
            todayRemaining: d.view.dailyCap.todayRemaining,
            weekRemaining: d.view.dailyCap.weekRemaining,
          },
    pace: d.view.pace,
  };
};

export const recurringCostResponse = (cost: RecurringCostEntry): RecurringCostResponse => {
  const common = {
    id: cost.id,
    name: cost.name,
    costGroup: cost.costGroup,
    archived: cost.archivedAt !== null,
  };
  switch (cost.kind) {
    case "fixed":
      return { ...common, kind: cost.kind, amount: cost.amount };
    case "annual_reserve":
      return {
        ...common,
        kind: cost.kind,
        annualAmount: cost.annualAmount,
        renewalMonth: cost.renewalMonth,
        installment: annualReserveInstallment(cost.annualAmount),
      };
    case "variable":
    case "occasional":
      return { ...common, kind: cost.kind, referenceAmount: cost.referenceAmount };
  }
};
