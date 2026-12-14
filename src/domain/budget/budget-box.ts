import type { PlainDate } from "../calendar/plain-date";
import { dateRangeBefore, weekCycleDays, weekdaysBetween } from "../calendar/weekday";
import type { BudgetBoxId } from "../ids";
import { type BoundedYen, type NonNegativeCalcYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** マスタの予算の枠（domain-design §3.1、schema §3.2） */
export type BudgetBox =
  | {
      readonly kind: "weekday";
      readonly id: BudgetBoxId;
      readonly name: NonEmptyText;
      readonly dailyAmount: BoundedYen;
    }
  | {
      readonly kind: "period";
      readonly id: BudgetBoxId;
      readonly name: NonEmptyText;
      readonly cycleAmount: BoundedYen;
    };

/** サイクル開始時に決まる枠の額（domain-design §3.1、schema §4.2） */
export type CycleBudgetBox =
  | {
      readonly kind: "weekday";
      readonly budgetBoxId: BudgetBoxId;
      readonly dailyAmount: BoundedYen;
      readonly cycleAmount: NonNegativeCalcYen;
    }
  | {
      readonly kind: "period";
      readonly budgetBoxId: BudgetBoxId;
      readonly cycleAmount: BoundedYen;
    };

/**
 * サイクルの開始日と次回精算目安日から、サイクルの枠の額を決める（要件 §6、domain-design §3.1）。
 * - weekday：dailyAmount × weekdaysBetween(start 〜 target の前日)
 * - period：cycleAmount
 */
export const cycleBudgetBox = (
  box: BudgetBox,
  start: PlainDate,
  target: PlainDate,
): CycleBudgetBox => {
  switch (box.kind) {
    case "weekday":
      return {
        kind: "weekday",
        budgetBoxId: box.id,
        dailyAmount: box.dailyAmount,
        cycleAmount: Yen.mulCount(box.dailyAmount, weekdaysBetween(dateRangeBefore(start, target))),
      };
    case "period":
      return {
        kind: "period",
        budgetBoxId: box.id,
        cycleAmount: box.cycleAmount,
      };
  }
};

/**
 * 期間型の枠の「今週の枠」（要件 §6、domain-design §3.6）。
 * - 目安日が週初め以前（目安日を過ぎた週）→ remainingAtWeekStart
 * - それ以外 → floor(remainingAtWeekStart × 今週のサイクル内日数 ÷ 週初めからのサイクルの残り日数)
 */
export const weekAllowance = <T extends Yen>(
  remainingAtWeekStart: T,
  weekStart: PlainDate,
  target: PlainDate,
): T => {
  const span = weekCycleDays(weekStart, target);
  switch (span.kind) {
    case "reached":
      return remainingAtWeekStart;
    case "ahead":
      return Yen.floorRatio(remainingAtWeekStart, span.daysInWeek, span.remainingDays);
  }
};
