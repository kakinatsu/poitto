import { PlainDate } from "../calendar/plain-date";
import { isWeekday } from "../calendar/weekday";
import type { OpenCycle } from "../cycle/open-cycle";
import type { BudgetBoxId } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import type { CycleBudgetBox } from "./budget-box";
import { weekAllowance } from "./week-allowance";

/**
 * 今のサイクルで集計した合計。サイクルの境目で 0 から数え直す。
 * 1兆円以下であることは、サイクルの合計の上限で保証する（要件 §6 合計の上限）。
 */
export type CycleTotal = BoundedYen;

/**
 * 発生日（暦日）で集計した合計。暦週はサイクルの境目をまたぐ。暦週の合計の上限の判定にだけ使う。
 * 上限の値が同じなので型は BoundedYen を共有し、名前で集計の契約を分ける（domain-design §3.6）。
 */
export type CalendarTotal = BoundedYen;

/** 枠ごとの、今のサイクルの支出合計。どれも今のサイクルの支出を、発生日で絞って集計する */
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
      readonly cycleAmount: BoundedYen;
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
  /** cycle.boxes と同じ順 */
  readonly boxes: readonly BoxView[];
  /** 目安日の当日か、過ぎた（要件 §6 精算時期） */
  readonly settlementDue: boolean;
};

const NO_USAGE: BoxUsage = {
  cycleTotal: Yen.zero,
  todayTotal: Yen.zero,
  sinceWeekStartTotal: Yen.zero,
};

/**
 * ダッシュボードの値（要件 §5.1・§6 予算の枠とダッシュボード、domain-design §3.6）。
 * 枠どうしで残りを融通しない。各枠の値は、その枠の額と支出だけから作る。
 * 入力は合計の上限以下なので、計算は失敗しない（domain-design §1.2）。
 */
export const buildDashboard = (input: DashboardInput): DashboardView => {
  // 週初め：今週の月曜日。サイクルの開始日が今週の途中なら、サイクルの開始日（要件 §6）
  const weekStart = PlainDate.later(PlainDate.weekStart(input.today), input.cycleStart);
  return {
    boxes: input.cycle.boxes.map((box) =>
      boxView(box, input.usage.get(box.budgetBoxId) ?? NO_USAGE, {
        today: input.today,
        weekStart,
        target: input.settlementTargetDate,
      }),
    ),
    settlementDue: input.today >= input.settlementTargetDate,
  };
};

type Dates = {
  readonly today: PlainDate;
  readonly weekStart: PlainDate;
  readonly target: PlainDate;
};

const boxView = (box: CycleBudgetBox, usage: BoxUsage, dates: Dates): BoxView => {
  // 枠のサイクルの残り ＝ 枠のサイクルの額 − 当サイクルのその枠の支出合計
  const cycleRemaining = Yen.linear([box.cycleAmount], [usage.cycleTotal]);
  switch (box.kind) {
    case "weekday":
      return {
        kind: "weekday",
        budgetBoxId: box.budgetBoxId,
        dailyAmount: box.dailyAmount,
        cycleAmount: box.cycleAmount,
        // 今日の残り ＝ 1日の目安額 − 今日のその枠の支出合計（今日が平日のときだけ）
        today: isWeekday(dates.today)
          ? { kind: "weekday", remaining: Yen.linear([box.dailyAmount], [usage.todayTotal]) }
          : { kind: "not_weekday" },
        cycleRemaining,
      };
    case "period": {
      // 週初めのサイクルの残り ＝ 枠のサイクルの額 − 週初めより前の支出合計。
      // 週初めより前の支出合計は「サイクル全体 − 週初め以降」なので、今週に使った額で今週の枠は変わらない
      const remainingAtWeekStart = Yen.linear(
        [box.cycleAmount, usage.sinceWeekStartTotal],
        [usage.cycleTotal],
      );
      const allowance = weekAllowance(remainingAtWeekStart, dates.weekStart, dates.target);
      return {
        kind: "period",
        budgetBoxId: box.budgetBoxId,
        cycleAmount: box.cycleAmount,
        weekAllowance: allowance,
        // 今週の残り ＝ 今週の枠 − 今週のその枠の支出合計
        weekRemaining: Yen.combine([allowance], [usage.sinceWeekStartTotal]),
        cycleRemaining,
      };
    }
  }
};
