// ドメインの値を、contract の応答の形に詰め替える（coding-guide §4.2：ドメインの値をそのまま JSON にしない）

import type {
  BudgetBox as BudgetBoxResponse,
  CycleBudgetBox as CycleBudgetBoxResponse,
} from "../contract/budget-box";
import type { Card as CardResponse } from "../contract/card";
import type { Category as CategoryResponse } from "../contract/category";
import type { DashboardBox, GetDashboardResponse } from "../contract/dashboard";
import type { Expense as ExpenseResponse, RecordExpenseResponse } from "../contract/expense";
import type { PlanBudgetBox as PlanBudgetBoxResponse, PlanResponse } from "../contract/plan";
import type { RecurringCost as RecurringCostResponse } from "../contract/recurring-cost";
import type { GetSettingsResponse } from "../contract/settings";
import type { GetFirstCycleResponse, SetUpResponse } from "../contract/setup";
import type { BudgetBox, CycleBudgetBox } from "../domain/budget/budget-box";
import type { BoxView } from "../domain/budget/dashboard";
import type { Instant } from "../domain/calendar/instant";
import { PlainMonth } from "../domain/calendar/month";
import { PlainDate } from "../domain/calendar/plain-date";
import type { Card } from "../domain/card/card";
import type { Category } from "../domain/category/category";
import type { Expense } from "../domain/expense/expense";
import type { BudgetBoxId } from "../domain/ids";
import type { NonEmptyText } from "../domain/non-empty-text";
import {
  type RecurringCostEntry,
  reserveInstallment,
} from "../domain/recurring-cost/recurring-cost";
import { nextChargeOnOrAfter } from "../domain/recurring-cost/reserve-schedule";
import type { Settings } from "../domain/settings/settings";
import type { SweepRule } from "../domain/settlement/sweep-rule";
import type { Dashboard } from "../usecase/dashboard/get-dashboard";
import type { RecordedExpenseWithBox } from "../usecase/expense/record-expense";
import type { PlanView } from "../usecase/plan/monthly-plan";
import type { SetUpResult } from "../usecase/ports";
import type { FirstCycle } from "../usecase/setup/first-cycle";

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
  pushEnabled: s.pushEnabled,
  shortcutDefaultCategoryId: s.shortcutDefaultCategoryId,
  sweepRule: sweepRuleResponse(s.sweepRule),
});

export const budgetBoxResponse = (box: BudgetBox): BudgetBoxResponse => {
  switch (box.kind) {
    case "weekday":
      return {
        id: box.id,
        kind: "weekday",
        name: box.name,
        dailyAmount: box.dailyAmount,
      };
    case "period":
      return {
        id: box.id,
        kind: "period",
        name: box.name,
        cycleAmount: box.cycleAmount,
      };
  }
};

export const cycleBudgetBoxResponse = (box: CycleBudgetBox): CycleBudgetBoxResponse => {
  switch (box.kind) {
    case "weekday":
      return {
        kind: "weekday",
        budgetBoxId: box.budgetBoxId,
        dailyAmount: box.dailyAmount,
        cycleAmount: box.cycleAmount,
      };
    case "period":
      return {
        kind: "period",
        budgetBoxId: box.budgetBoxId,
        cycleAmount: box.cycleAmount,
      };
  }
};

export const cardResponse = (card: Card): CardResponse => ({
  id: card.id,
  name: card.name,
  archived: card.archivedAt !== null,
});

export const setUpResponse = (result: SetUpResult): SetUpResponse => ({
  settings: settingsResponse(result.settings),
  budgetBoxes: result.budgetBoxes.map(budgetBoxResponse),
  cards: result.cards.map(cardResponse),
  cycle: {
    id: result.cycle.id,
    startedAt: instant(result.cycle.startedAt),
    openingNetBalance: result.cycle.openingNetBalance,
    boxes: result.cycle.boxes.map(cycleBudgetBoxResponse),
  },
});

export const firstCycleResponse = (c: FirstCycle): GetFirstCycleResponse => ({
  today: date(c.today),
  settlementTargetDate: date(c.settlementTargetDate),
  days: c.days,
  weekdays: c.weekdays,
});

export const categoryResponse = (c: Category): CategoryResponse => ({
  id: c.id,
  name: c.name,
  budgetBoxId: c.budgetBoxId,
  archived: c.archivedAt !== null,
});

export const expenseResponse = (e: Expense): ExpenseResponse => ({
  id: e.id,
  createdAt: instant(e.createdAt),
  occurredOn: date(e.occurredOn),
  amount: e.spent.amount,
  pointsUsed: e.spent.pointsUsed,
  categoryId: e.categoryId,
  memo: e.memo,
  fromSavings: e.fromSavings,
  source: e.source,
});

const boxNames = (boxes: readonly BudgetBox[]) => {
  const names = new Map(boxes.map((box) => [box.id, box.name]));
  return (id: BudgetBoxId): NonEmptyText => {
    const name = names.get(id);
    if (name === undefined) {
      throw new Error(`予算の枠が見つかりません（${id}）`);
    }
    return name;
  };
};

export const dashboardBoxResponse = (
  box: BoxView,
  nameOf: (id: BudgetBoxId) => NonEmptyText,
): DashboardBox => {
  switch (box.kind) {
    case "weekday":
      return {
        kind: "weekday",
        budgetBoxId: box.budgetBoxId,
        name: nameOf(box.budgetBoxId),
        dailyAmount: box.dailyAmount,
        cycleAmount: box.cycleAmount,
        today: box.today,
        carriedOver: box.carriedOver,
        overflowToday:
          box.overflowToday === null
            ? null
            : {
                fromBoxName: nameOf(box.overflowToday.budgetBoxId),
                amount: box.overflowToday.amount,
              },
      };
    case "period":
      return {
        kind: "period",
        budgetBoxId: box.budgetBoxId,
        name: nameOf(box.budgetBoxId),
        cycleAmount: box.cycleAmount,
        weekAllowance: box.weekAllowance,
        weekAllowanceChange: box.weekAllowanceChange,
        weekRemaining: box.weekRemaining,
        cycleRemaining: box.cycleRemaining,
        overflowReceived: box.overflowReceived,
        dailyGuide: box.dailyGuide,
      };
  }
};

export const dashboardResponse = (d: Dashboard): GetDashboardResponse => {
  const nameOf = boxNames(d.budgetBoxes);
  return {
    cycleId: d.cycleId,
    today: date(d.today),
    cycleStartedOn: date(d.cycleStartedOn),
    settlementTargetDate: date(d.settlementTargetDate),
    boxes: d.view.boxes.map((box) => dashboardBoxResponse(box, nameOf)),
    fromSavingsTotal: d.fromSavingsTotal,
    settlementDue: d.view.settlementDue,
  };
};

export const recordedExpenseResponse = (
  recorded: RecordedExpenseWithBox,
): RecordExpenseResponse => {
  const box = recorded.boxes.find((b) => b.budgetBoxId === recorded.budgetBoxId);
  if (box === undefined) {
    throw new Error(`予算の枠が見つかりません（${recorded.budgetBoxId}）`);
  }
  return {
    expense: expenseResponse(recorded.expense),
    box: dashboardBoxResponse(box, boxNames(recorded.budgetBoxes)),
    fromSavingsTotal: recorded.fromSavingsTotal,
  };
};

export const recurringCostResponse = (
  cost: RecurringCostEntry,
  today: PlainDate,
): RecurringCostResponse => {
  const common = {
    id: cost.id,
    name: cost.name,
    costGroup: cost.costGroup,
    chargeDay: cost.chargeDay,
    archived: cost.archivedAt !== null,
  };
  switch (cost.kind) {
    case "fixed":
      return { ...common, kind: cost.kind, amount: cost.amount };
    case "annual_reserve": {
      const next = nextChargeOnOrAfter(cost.schedule, cost.chargeDay, today);
      return {
        ...common,
        kind: cost.kind,
        chargeAmount: cost.chargeAmount,
        intervalMonths: cost.schedule.intervalMonths,
        renewalMonth: cost.schedule.renewalMonth,
        renewalYear: cost.schedule.renewalYear,
        installment: reserveInstallment(cost.chargeAmount, cost.schedule.intervalMonths),
        nextChargeMonth: next === null ? null : PlainMonth.of(next),
        nextChargeDate: next === null ? null : date(next),
      };
    }
    case "variable":
    case "occasional":
      return { ...common, kind: cost.kind, referenceAmount: cost.referenceAmount };
  }
};

const planBudgetBoxResponse = (
  box: CycleBudgetBox,
  nameOf: (id: BudgetBoxId) => NonEmptyText,
): PlanBudgetBoxResponse => {
  switch (box.kind) {
    case "weekday":
      return {
        kind: "weekday",
        id: box.budgetBoxId,
        name: nameOf(box.budgetBoxId),
        dailyAmount: box.dailyAmount,
        cycleAmount: box.cycleAmount,
      };
    case "period":
      return {
        kind: "period",
        id: box.budgetBoxId,
        name: nameOf(box.budgetBoxId),
        cycleAmount: box.cycleAmount,
      };
  }
};

export const planResponse = (view: PlanView): PlanResponse => {
  const nameOf = boxNames(view.budgetBoxes);
  return {
    salary: view.plan.salary,
    recurringCosts: {
      total: view.plan.recurringCosts.total,
      includedCount: view.plan.recurringCosts.includedCount,
      unestimatedVariables: view.plan.recurringCosts.unestimatedVariables.map((item) => ({
        id: item.id,
        name: item.name,
      })),
      occasional: view.plan.recurringCosts.occasional.map((item) => ({
        id: item.id,
        name: item.name,
        referenceAmount: item.referenceAmount,
      })),
    },
    budgetBoxes: view.plan.budgetBoxes.map((box) => planBudgetBoxResponse(box, nameOf)),
    budgetBoxTotal: view.plan.budgetBoxTotal,
    surplus: view.plan.surplus,
    period: {
      start: date(view.plan.period.start),
      end: date(view.plan.period.end),
      weekdays: view.plan.period.weekdays,
    },
    previousActual:
      view.previousActual === null
        ? null
        : {
            startedOn: date(view.previousActual.startedOn),
            completedOn: date(view.previousActual.completedOn),
            salary: view.previousActual.salary,
            recurringCostTotal: view.previousActual.recurringCostTotal,
            variableTotal: view.previousActual.variableTotal,
          },
  };
};
