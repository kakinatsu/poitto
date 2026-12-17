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

/** すべての枠のサイクル額と、その合計をまとめて求める */
export const buildCycleBudgetBoxes = (
  boxes: readonly BudgetBox[],
  start: PlainDate,
  target: PlainDate,
): Result<
  { readonly boxes: readonly CycleBudgetBox[]; readonly total: BoundedYen },
  CycleBudgetBoxError
> =>
  Result.all(boxes.map((box) => cycleBudgetBox(box, start, target))).andThen((built) =>
    variableBudget(built).map((total) => ({ boxes: built, total })),
  );

/** 予算の枠の一覧の更新で送られた 1 件（domain-design §7.1）。追加・削除や型の変更はしない */
export type BudgetBoxInput = {
  readonly id: BudgetBoxId;
  readonly name: NonEmptyText;
  readonly amount: BoundedYen;
};

export type BudgetBoxWrite = BudgetBoxInput;

export type BudgetBoxUpdateError =
  | { readonly type: "UnknownBudgetBoxId"; readonly id: BudgetBoxId }
  | { readonly type: "BudgetBoxIdDuplicated"; readonly id: BudgetBoxId }
  | { readonly type: "BudgetBoxMissing"; readonly id: BudgetBoxId }
  | { readonly type: "BudgetBoxNameDuplicated"; readonly name: NonEmptyText };

/**
 * 予算の枠の更新（PUT /api/budget-boxes、domain-design §7.1）を検証する。
 * 既存のすべての枠を過不足なく送らせ、名前と額だけを更新する（並び順や型は変えない）。
 */
export const planBudgetBoxUpdate = (
  current: readonly BudgetBox[],
  inputs: readonly BudgetBoxInput[],
): Result<readonly BudgetBoxWrite[], BudgetBoxUpdateError> => {
  const existingIds = new Set(current.map((b) => b.id));
  const sentIds = inputs.map((input) => input.id);
  const unknown = sentIds.find((id) => !existingIds.has(id));
  if (unknown !== undefined) {
    return Result.err({ type: "UnknownBudgetBoxId", id: unknown });
  }
  const duplicatedId = sentIds.find((id, i) => sentIds.indexOf(id) !== i);
  if (duplicatedId !== undefined) {
    return Result.err({ type: "BudgetBoxIdDuplicated", id: duplicatedId });
  }
  const missing = current.find((b) => !sentIds.includes(b.id));
  if (missing !== undefined) {
    return Result.err({ type: "BudgetBoxMissing", id: missing.id });
  }
  const names = inputs.map((input) => input.name);
  const duplicatedName = names.find((n, i) => names.indexOf(n) !== i);
  if (duplicatedName !== undefined) {
    return Result.err({ type: "BudgetBoxNameDuplicated", name: duplicatedName });
  }
  return Result.ok(inputs);
};
