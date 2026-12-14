import { Result } from "better-result";
import type { BoundedYen } from "../money/yen";

export type SpentAmount = { readonly amount: BoundedYen; readonly pointsUsed: BoundedYen };
export const spentAmount = (
  amount: BoundedYen,
  pointsUsed: BoundedYen,
): Result<SpentAmount, { readonly type: "NothingSpent" }> =>
  amount === 0 && pointsUsed === 0
    ? Result.err({ type: "NothingSpent" })
    : Result.ok({ amount, pointsUsed });
