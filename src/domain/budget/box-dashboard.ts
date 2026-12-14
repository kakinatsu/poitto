import { PlainDate } from "../calendar/plain-date";
import { isWeekday, maxDate } from "../calendar/weekday";
import type { OpenCycle } from "../cycle/net-cycle";
import type { BudgetBoxId } from "../ids";
import { type BoundedYen, type NonNegativeCalcYen, Yen } from "../money/yen";
import { type CycleBudgetBox, weekAllowance } from "./budget-box";
import type { CycleTotal } from "./dashboard";

/** 今のサイクルの支出を、枠ごと・期間別に集計した値（domain-design §3.6） */
export type BoxUsage = {
  readonly cycleTotal: CycleTotal;
  readonly todayTotal: CycleTotal;
  readonly sinceWeekStartTotal: CycleTotal;
};

export type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: OpenCycle;
  readonly cycleStart: PlainDate;
  readonly settlementTargetDate: PlainDate;
  readonly usage: ReadonlyMap<BudgetBoxId, BoxUsage>;
};

export type BoxView =
  | {
      readonly kind: "weekday";
      readonly budgetBoxId: BudgetBoxId;
      readonly dailyAmount: BoundedYen;
      readonly cycleAmount: NonNegativeCalcYen;
      readonly today:
        | { readonly kind: "weekday"; readonly remaining: Yen }
        | { readonly kind: "not_weekday" };
      readonly cycleRemaining: Yen;
    }
  | {
      readonly kind: "period";
      readonly budgetBoxId: BudgetBoxId;
      readonly cycleAmount: BoundedYen;
      readonly weekAllowance: Yen;
      readonly weekRemaining: Yen;
      readonly cycleRemaining: Yen;
    };

export type DashboardView = {
  readonly boxes: readonly BoxView[];
  readonly settlementDue: boolean;
};

const ZERO_USAGE: BoxUsage = {
  cycleTotal: Yen.zero,
  todayTotal: Yen.zero,
  sinceWeekStartTotal: Yen.zero,
};

const buildBoxView = (
  box: CycleBudgetBox,
  usage: BoxUsage,
  today: PlainDate,
  weekStart: PlainDate,
  target: PlainDate,
): BoxView => {
  const cycleRemaining = Yen.linear([box.cycleAmount], [usage.cycleTotal]);
  switch (box.kind) {
    case "weekday":
      return {
        kind: "weekday",
        budgetBoxId: box.budgetBoxId,
        dailyAmount: box.dailyAmount,
        cycleAmount: box.cycleAmount,
        today: isWeekday(today)
          ? { kind: "weekday", remaining: Yen.linear([box.dailyAmount], [usage.todayTotal]) }
          : { kind: "not_weekday" },
        cycleRemaining,
      };
    case "period": {
      const remainingAtWeekStart = Yen.linear(
        [box.cycleAmount, usage.sinceWeekStartTotal],
        [usage.cycleTotal],
      );
      const allowance = weekAllowance(remainingAtWeekStart, weekStart, target);
      return {
        kind: "period",
        budgetBoxId: box.budgetBoxId,
        cycleAmount: box.cycleAmount,
        weekAllowance: allowance,
        weekRemaining: Yen.linear([allowance], [usage.sinceWeekStartTotal]),
        cycleRemaining,
      };
    }
  }
};

/**
 * ダッシュボードの値（要件 §5.1・§6 予算の枠とダッシュボード、domain-design §3.6）。
 * 入力は合計の上限以下なので、計算は失敗しない（domain-design §1.2）。
 */
export const buildDashboard = (input: DashboardInput): DashboardView => {
  const weekStart = maxDate(PlainDate.weekStart(input.today), input.cycleStart);
  return {
    boxes: input.cycle.boxes.map((box) =>
      buildBoxView(
        box,
        input.usage.get(box.budgetBoxId) ?? ZERO_USAGE,
        input.today,
        weekStart,
        input.settlementTargetDate,
      ),
    ),
    settlementDue: input.today >= input.settlementTargetDate,
  };
};
