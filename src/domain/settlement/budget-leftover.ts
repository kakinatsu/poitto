import type { Result } from "better-result";
import type { BudgetBoxId } from "../ids";
import { type BoundedYen, Yen, type YenError } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** 予算の枠の、1 サイクルの額と支出 */
export type BoxSpending = {
  readonly budgetBoxId: BudgetBoxId;
  readonly name: NonEmptyText;
  readonly cycleAmount: BoundedYen;
  /** その枠の支出合計。「貯金から出す」の印を付けた支出は含めない */
  readonly spent: BoundedYen;
};

/** 精算したサイクルの、予算の余り（Issue #203）。マイナスは超過を表す */
export type BudgetLeftover = {
  readonly boxes: readonly {
    readonly budgetBoxId: BudgetBoxId;
    readonly name: NonEmptyText;
    readonly leftover: Yen;
  }[];
  /** 余りに足す記録漏れ（記録漏れの符号を反転した額）。どの枠の支出か分からないので、枠とは別に持つ */
  readonly unrecorded: Yen;
  readonly total: Yen;
};

/**
 * 予算の余り ＝ 枠ごとの（サイクルの額 − 支出合計）の合計 − 記録漏れ。
 * 合計は、要件 §6 の「当月の変動費の枠 − 変動費の実績合計」と一致する。
 * 平日型の枠の超過は、その枠の余りから引く。ダッシュボードのように期間型の枠へは移さない。
 */
export const budgetLeftover = (
  boxes: readonly BoxSpending[],
  unrecordedAmount: Yen,
): Result<BudgetLeftover, YenError> => {
  const leftovers = boxes.map((box) => ({
    budgetBoxId: box.budgetBoxId,
    name: box.name,
    leftover: Yen.subNonNegative(box.cycleAmount, box.spent),
  }));
  const unrecorded = Yen.negate(unrecordedAmount);
  return Yen.sum([...leftovers.map((box) => box.leftover), unrecorded]).map((total) => ({
    boxes: leftovers,
    unrecorded,
    total,
  }));
};
