import type { CycleTotal } from "../budget/dashboard";
import type { CardId } from "../ids";
import {
  type BoundedYen,
  type CalcYen,
  type NonNegativeCalcYen,
  type PositiveYen,
  type SignedBoundedYen,
  Yen,
} from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { Transfer } from "./transfer";

export type CardBalance = {
  readonly cardId: CardId;
  readonly name: NonEmptyText;
  readonly unpaid: BoundedYen;
};

/** ステップ 3 で写す残高（domain-design §3.5） */
export type Balances = {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly CardBalance[];
};

/** ステップ 3 で写した残高と、その時点の支出の変更回数（schema §4.4・§5.3） */
export type BalancesEntry = {
  readonly balances: Balances;
  readonly atChangeCount: number;
};

export type CheckedTransfer = {
  readonly transfer: Transfer;
  readonly checked: boolean;
};

/** 登録カードの未払い合計 */
export const cardUnpaidTotal = (balances: Balances): NonNegativeCalcYen =>
  Yen.sumCalc(balances.cards.map((card) => card.unpaid));

/**
 * 正味残高 ＝ メイン ＋ デビット ＋ Suica ＋ PayPay ＋ 現金 − 全カードの未払い合計（要件 §6）。
 */
export const netBalance = (balances: Balances): CalcYen =>
  Yen.linear(
    [balances.main, balances.debit, balances.suica, balances.paypay, balances.cash],
    [cardUnpaidTotal(balances)],
  );

export type ExpectedNetInput = {
  readonly openingNetBalance: SignedBoundedYen;
  readonly previousOutflow: SignedBoundedYen;
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly chargedCostTotal: NonNegativeCalcYen;
  readonly expenseTotal: CycleTotal;
};

/**
 * 見込みの正味残高 ＝ 前回の正味残高 − 前回の外への振替 ＋（今回の給料 ＋ 臨時収入）− 期間中に引き落とされた定期支出 − 当サイクルの支出合計（要件 §6）。
 */
export const expectedNetBalance = (input: ExpectedNetInput): CalcYen =>
  Yen.linear(
    [input.openingNetBalance, input.salary, input.extraIncome],
    [input.previousOutflow, input.chargedCostTotal, input.expenseTotal],
  );

/** 記録漏れ ＝ 見込みの正味残高 − 今回の正味残高（要件 §6） */
export const unrecordedAmount = (expected: CalcYen, actual: CalcYen): CalcYen =>
  Yen.linear([expected], [actual]);

const outflowPlus = (transfer: Transfer): readonly PositiveYen[] => {
  switch (transfer.kind) {
    case "savings":
    case "extra_repayment":
      return [transfer.amount];
    case "debit_refill":
    case "debit_return":
    case "savings_withdrawal":
      return [];
  }
};

const outflowMinus = (transfer: Transfer): readonly PositiveYen[] => {
  switch (transfer.kind) {
    case "savings_withdrawal":
      return [transfer.amount];
    case "savings":
    case "extra_repayment":
    case "debit_refill":
    case "debit_return":
      return [];
  }
};

/**
 * 前回の外への振替（要件 §6、domain-design §3.5）。
 * チェック済みの savings ＋ extra_repayment − savings_withdrawal。debit_refill・debit_return は数えない。
 */
export const previousOutflow = (transfers: readonly CheckedTransfer[]): Yen => {
  const checked = transfers.filter((item) => item.checked).map((item) => item.transfer);
  return Yen.netOf(checked.flatMap(outflowPlus), checked.flatMap(outflowMinus));
};

/** 記録漏れがマイナスか 5,000 円以上なら確認ダイアログを求める（要件 §5.3-4） */
export const needsUnrecordedConfirmation = (amount: Yen): boolean => amount < 0 || amount >= 5_000;
