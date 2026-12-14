import { Result } from "better-result";
import type { BoundedYen } from "../money/yen";

/**
 * 支出額とポイントの組（要件 §4 用語・§5.2、domain-design §3.2）。
 * 支出額はポイントの分を差し引いた額で、0 も許す。元の金額は amount + pointsUsed で求まる。
 * 予算の枠・合計の上限・記録漏れの計算に使うのは amount だけ（ポイントではお金が出ないため）。
 */
export type SpentAmount = {
  readonly amount: BoundedYen;
  readonly pointsUsed: BoundedYen;
};

/** 支出額も使ったポイントも 0 円（何も使っていない） */
export type SpentAmountError = { readonly type: "NothingSpent" };

/** 支出額と使ったポイントの合計が 1 円以上のときだけ作る（要件 §5.2） */
export const spentAmount = (
  amount: BoundedYen,
  pointsUsed: BoundedYen,
): Result<SpentAmount, SpentAmountError> =>
  amount > 0 || pointsUsed > 0
    ? Result.ok({ amount, pointsUsed })
    : Result.err({ type: "NothingSpent" });
