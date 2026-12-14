import type { Result } from "better-result";
import { type SignedBoundedYen, Yen } from "../money/yen";
import type { Transfer } from "./transfer";

/** 前回の精算の振替の行と、そのチェック状態（schema §5.4） */
export type CheckedTransfer = { readonly transfer: Transfer; readonly checked: boolean };

/** 前回の外への振替の絶対値が、合計の上限（1兆円）を超える */
export type PreviousOutflowError = { readonly type: "AboveTotalLimit" };

/** 正味残高を外へ動かした額。デビット口座との間の振替は正味残高を変えないので 0 とする */
const outflowOf = ({ transfer, checked }: CheckedTransfer): Yen => {
  if (!checked) {
    return Yen.zero;
  }
  switch (transfer.kind) {
    case "savings":
    case "extra_repayment":
      return transfer.amount;
    case "savings_withdrawal":
      return Yen.negate(transfer.amount);
    case "debit_refill":
    case "debit_return":
      return Yen.zero;
  }
};

/**
 * 前回の外への振替 ＝ チェック済みの 貯金 ＋ 追加返済 − 補填（要件 §6）。
 * 振替の行の数と金額は型で抑えられないので、結果の絶対値が 1兆円を超えたら失敗する。
 * 精算 1 回の振替は種類ごとに 1 行までで、どれも 1兆円に遠く届かないので、ふつうは失敗しない。
 */
export const previousOutflow = (
  transfers: readonly CheckedTransfer[],
): Result<SignedBoundedYen, PreviousOutflowError> =>
  Yen.sum(transfers.map(outflowOf))
    .andThen((total) => Yen.signedBounded(total))
    .mapError((): PreviousOutflowError => ({ type: "AboveTotalLimit" }));
