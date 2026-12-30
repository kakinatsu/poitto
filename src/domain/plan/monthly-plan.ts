import { Result } from "better-result";
import { type BudgetBox, buildCycleBudgetBoxes, type CycleBudgetBox } from "../budget/budget-box";
import { DateRange } from "../calendar/date-range";
import { type DayOfMonth, type OffsetDays, settlementTargetDate } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { weekdaysBetween } from "../calendar/weekday";
import type { BudgetBoxId, RecurringCostId } from "../ids";
import { type BoundedYen, type LinearYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { ConfirmedCostLine } from "../recurring-cost/cost-line";
import { type RecurringCostEntry, reserveInstallment } from "../recurring-cost/recurring-cost";

/** 平日数を数えた次のサイクルの期間と日数（Issue #192） */
export type PlanPeriod = {
  readonly start: PlainDate;
  readonly end: PlainDate;
  readonly weekdays: number;
};

/** 目安額がなく 0 円で数えた毎月変動の定期支出 */
export type UnestimatedVariableCost = {
  readonly id: RecurringCostId;
  readonly name: NonEmptyText;
};

/** 合計に入れずに別に示す使用中の不定期項目 */
export type OccasionalPlanCost = {
  readonly id: RecurringCostId;
  readonly name: NonEmptyText;
  readonly referenceAmount: BoundedYen | null;
};

/** 1か月の計画における定期支出の集計結果 */
export type PlanRecurringCosts = {
  readonly total: BoundedYen;
  /** 毎サイクルの定期支出として合計に数えた使用中件数（不定期とアーカイブ済みは含めない） */
  readonly includedCount: number;
  readonly unestimatedVariables: readonly UnestimatedVariableCost[];
  readonly occasional: readonly OccasionalPlanCost[];
};

export type MonthlyPlanInput = {
  readonly today: PlainDate;
  readonly cycleStart: PlainDate;
  readonly payday: DayOfMonth;
  readonly reminderOffsetDays: OffsetDays;
  readonly salary: BoundedYen;
  readonly recurringCosts: readonly RecurringCostEntry[];
  readonly budgetBoxes: readonly BudgetBox[];
};

export type MonthlyPlan = {
  readonly salary: BoundedYen;
  readonly recurringCosts: PlanRecurringCosts;
  readonly budgetBoxes: readonly CycleBudgetBox[];
  readonly budgetBoxTotal: BoundedYen;
  /** 給料の見込み − 定期支出の合計 − 枠ごとのサイクルの額の合計（負なら不足） */
  readonly surplus: LinearYen;
  readonly period: PlanPeriod;
};

export type MonthlyPlanError =
  | { readonly type: "CalendarOutOfRange" }
  | { readonly type: "AboveTotalLimit"; readonly scope: "plan" };

/** 計画の計算・保存で送られた枠の額の 1 件 */
export type PlanBudgetBoxAmountInput = {
  readonly id: BudgetBoxId;
  readonly amount: BoundedYen;
};

export type PlanBudgetBoxError =
  | { readonly type: "UnknownBudgetBoxId"; readonly id: BudgetBoxId }
  | { readonly type: "BudgetBoxIdDuplicated"; readonly id: BudgetBoxId }
  | { readonly type: "BudgetBoxMissing"; readonly id: BudgetBoxId };

const withBoxAmount = (box: BudgetBox, amount: BoundedYen): BudgetBox => {
  switch (box.kind) {
    case "weekday":
      return { ...box, dailyAmount: amount };
    case "period":
      return { ...box, cycleAmount: amount };
  }
};

const plannedRecurringAmounts = (cost: RecurringCostEntry): readonly BoundedYen[] => {
  switch (cost.kind) {
    case "fixed":
      return [cost.amount];
    case "annual_reserve":
      return [reserveInstallment(cost.chargeAmount, cost.schedule.intervalMonths)];
    case "variable":
      return [cost.referenceAmount ?? Yen.zero];
    case "occasional":
      return [];
  }
};

/**
 * 予算の枠マスタに、入力された枠ごとの額だけを当てはめる。
 * 既存のすべての枠を過不足なく送らせ、名前・型・並び順は変えない。
 */
export const applyPlanBudgetBoxAmounts = (
  current: readonly BudgetBox[],
  inputs: readonly PlanBudgetBoxAmountInput[],
): Result<readonly BudgetBox[], PlanBudgetBoxError> => {
  const existingIds = new Set(current.map((box) => box.id));
  const amountById = new Map<BudgetBoxId, BoundedYen>();
  for (const input of inputs) {
    if (!existingIds.has(input.id)) {
      return Result.err({ type: "UnknownBudgetBoxId", id: input.id });
    }
    if (amountById.has(input.id)) {
      return Result.err({ type: "BudgetBoxIdDuplicated", id: input.id });
    }
    amountById.set(input.id, input.amount);
  }
  return Result.all(
    current.map((box): Result<BudgetBox, PlanBudgetBoxError> => {
      const amount = amountById.get(box.id);
      if (amount === undefined) {
        return Result.err({ type: "BudgetBoxMissing", id: box.id });
      }
      return Result.ok(withBoxAmount(box, amount));
    }),
  );
};

/**
 * 予算どおりに使ったときに 1 サイクルで余る額と内訳を計算する（要件 §6 1か月の計画）。
 * 平日数を数える期間は、変えた予算が最初に使われる次のサイクルとする：
 * - 開始：次回精算目安日（目安日を過ぎて未精算なら今日）
 * - 終わり：その開始日から決まる、さらに次の精算目安日の前日
 */
export const computeMonthlyPlan = (
  input: MonthlyPlanInput,
): Result<MonthlyPlan, MonthlyPlanError> =>
  Result.gen(function* () {
    const currentTarget = yield* settlementTargetDate(
      input.cycleStart,
      input.payday,
      input.reminderOffsetDays,
    ).mapError((): MonthlyPlanError => ({ type: "CalendarOutOfRange" }));
    const periodStart = PlainDate.later(currentTarget, input.today);
    const nextTarget = yield* settlementTargetDate(
      periodStart,
      input.payday,
      input.reminderOffsetDays,
    ).mapError((): MonthlyPlanError => ({ type: "CalendarOutOfRange" }));
    const range = DateRange.fromUntil(periodStart, nextTarget);
    const period: PlanPeriod = {
      start: range.from,
      end: range.to,
      weekdays: weekdaysBetween(range),
    };

    const activeCosts = input.recurringCosts.filter((cost) => cost.archivedAt === null);
    const recurringAmounts = activeCosts.flatMap(plannedRecurringAmounts);
    const unestimatedVariables = activeCosts.flatMap((cost): readonly UnestimatedVariableCost[] =>
      cost.kind === "variable" && cost.referenceAmount === null
        ? [{ id: cost.id, name: cost.name }]
        : [],
    );
    const occasional = activeCosts.flatMap((cost): readonly OccasionalPlanCost[] =>
      cost.kind === "occasional"
        ? [{ id: cost.id, name: cost.name, referenceAmount: cost.referenceAmount }]
        : [],
    );
    const recurringTotal = yield* Yen.sumBounded(recurringAmounts).mapError(
      (): MonthlyPlanError => ({ type: "AboveTotalLimit", scope: "plan" }),
    );

    const builtBoxes = yield* buildCycleBudgetBoxes(
      input.budgetBoxes,
      periodStart,
      nextTarget,
    ).mapError((): MonthlyPlanError => ({ type: "AboveTotalLimit", scope: "plan" }));

    // 要件 §6 1か月の計画：余る額 ＝ 給料の見込み − 定期支出の合計 − 枠ごとのサイクルの額の合計
    const surplus = Yen.linear([input.salary], [recurringTotal, builtBoxes.total]);

    return Result.ok({
      salary: input.salary,
      recurringCosts: {
        total: recurringTotal,
        includedCount: recurringAmounts.length,
        unestimatedVariables,
        occasional,
      },
      budgetBoxes: builtBoxes.boxes,
      budgetBoxTotal: builtBoxes.total,
      surplus,
      period,
    });
  });

/** 直近の確定済み精算から前回の実績を求めるための入力 */
export type PreviousSettlementSnapshot = {
  readonly startedOn: PlainDate;
  readonly completedOn: PlainDate;
  /** 精算で入力した給料。臨時収入は含めない */
  readonly salary: BoundedYen;
  readonly costLines: readonly ConfirmedCostLine[];
  /** 当サイクルの支出合計（ポイントを除く） */
  readonly expenseTotal: BoundedYen;
  /** 当サイクルの「貯金から出した額」合計 */
  readonly fromSavingsTotal: BoundedYen;
  /** 精算の記録漏れ */
  readonly unrecordedAmount: Yen;
};

/** 計画画面に添える前回の実績 */
export type PreviousPlanActual = {
  readonly startedOn: PlainDate;
  readonly completedOn: PlainDate;
  readonly salary: BoundedYen;
  /** 精算の定期支出の行の合計（臨時固定費は含めない。発生した不定期は含む） */
  readonly recurringCostTotal: BoundedYen;
  /** 変動費の実績合計（当サイクルの支出合計 − 貯金から出した額 ＋ 記録漏れ） */
  readonly variableTotal: Yen;
};

export type PreviousActualError = { readonly type: "PreviousActualOutOfRange" };

/**
 * 直近の確定済み精算から、計画画面に添える前回の実績を計算する（要件 §6）。
 */
export const computePreviousPlanActual = (
  snapshot: PreviousSettlementSnapshot,
): Result<PreviousPlanActual, PreviousActualError> =>
  Result.gen(function* () {
    const recurringAmounts = snapshot.costLines
      .filter((line) => line.source !== "adhoc")
      .map((line) => line.amount);
    const recurringCostTotal = yield* Yen.sumBounded(recurringAmounts).mapError(
      (): PreviousActualError => ({ type: "PreviousActualOutOfRange" }),
    );
    // 要件 §6 変動費の実績合計 ＝ 当サイクルの支出合計 − 貯金から出した額 ＋ 記録漏れ
    const recordedVariable = Yen.linear([snapshot.expenseTotal], [snapshot.fromSavingsTotal]);
    const variableTotal = yield* Yen.add(recordedVariable, snapshot.unrecordedAmount).mapError(
      (): PreviousActualError => ({ type: "PreviousActualOutOfRange" }),
    );
    return Result.ok({
      startedOn: snapshot.startedOn,
      completedOn: snapshot.completedOn,
      salary: snapshot.salary,
      recurringCostTotal,
      variableTotal,
    });
  });
