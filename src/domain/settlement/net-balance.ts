import type { Id } from "../ids";
import type { BoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { Transfer } from "./transfer";
export type CardId = Id<"Card">;
export type Balances = {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly {
    readonly cardId: CardId;
    readonly name: NonEmptyText;
    readonly unpaid: BoundedYen;
  }[];
};
export const cardTotal = (b: Balances): Yen => b.cards.reduce((sum, c) => sum + c.unpaid, 0) as Yen;
export const netBalance = (b: Balances): Yen =>
  (b.main + b.debit + b.suica + b.paypay + b.cash - cardTotal(b)) as Yen;
export const previousOutflow = (rows: readonly (Transfer & { readonly checked: boolean })[]): Yen =>
  rows.reduce((sum, row) => {
    if (!row.checked) return sum;
    switch (row.kind) {
      case "debit_refill":
      case "debit_return":
        return sum;
      case "savings_withdrawal":
        return sum - row.amount;
      case "extra_repayment":
      case "savings":
        return sum + row.amount;
    }
  }, 0) as Yen;
export const needsUnrecordedConfirmation = (amount: Yen): boolean => amount < 0 || amount >= 5000;
