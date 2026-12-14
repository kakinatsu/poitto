import { Result } from "better-result";
import { DateRange } from "../calendar/date-range";
import type { PlainDate } from "../calendar/plain-date";
import { weekdaysBetween } from "../calendar/weekday";
import type { BudgetBoxId } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** マスタの予算の枠。型ごとに持つ値が違う（domain-design §3.1、schema §3.2） */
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

/** サイクルの開始時に決まる枠の額（domain-design §3.1） */
export type CycleBudgetBox =
  | {
      readonly kind: "weekday";
      readonly budgetBoxId: BudgetBoxId;
      readonly dailyAmount: BoundedYen;
      readonly cycleAmount: BoundedYen;
    }
  | {
      readonly kind: "period";
      readonly budgetBoxId: BudgetBoxId;
      readonly cycleAmount: BoundedYen;
    };

/** 平日型の枠のサイクルの額が、合計の上限（1兆円）を超える */
export type CycleBudgetBoxError = { readonly type: "AboveTotalLimit" };

/**
 * サイクルの開始日と目安日から、サイクルの枠の額を決める（要件 §6 予算の枠とダッシュボード）。
 * - 平日型：1日の目安額 × 開始日〜目安日の前日の平日数
 * - 期間型：マスタの額のまま
 * 平日型は、型の上では 1日の目安額も日数も上限がないので、積が 1兆円を超えたら失敗にする。
 * 入力（1日の目安額は 1億円以下）と 1 サイクルの日数では、ふつうは届かない。
 */
export const cycleBudgetBox = (
  box: BudgetBox,
  start: PlainDate,
  target: PlainDate,
): Result<CycleBudgetBox, CycleBudgetBoxError> => {
  switch (box.kind) {
    case "weekday":
      return Yen.timesBounded(box.dailyAmount, weekdaysBetween(DateRange.fromUntil(start, target)))
        .map(
          (cycleAmount): CycleBudgetBox => ({
            kind: "weekday",
            budgetBoxId: box.id,
            dailyAmount: box.dailyAmount,
            cycleAmount,
          }),
        )
        .mapError((): CycleBudgetBoxError => ({ type: "AboveTotalLimit" }));
    case "period":
      return Result.ok({ kind: "period", budgetBoxId: box.id, cycleAmount: box.cycleAmount });
  }
};

/** 変動費の枠：枠のサイクルの額の合計（要件 §6）。合計が 1兆円を超えたら失敗する */
export const variableBudget = (
  boxes: readonly CycleBudgetBox[],
): Result<BoundedYen, CycleBudgetBoxError> =>
  Yen.sumBounded(boxes.map((box) => box.cycleAmount)).mapError(
    (): CycleBudgetBoxError => ({ type: "AboveTotalLimit" }),
  );
