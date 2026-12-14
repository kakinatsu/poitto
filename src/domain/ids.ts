import { Result } from "better-result";

declare const idBrand: unique symbol;

/** 各テーブルの ID。1 以上の整数（coding-guide §4.1）。K でテーブルを区別し、取り違えを型エラーにする */
export type Id<K extends string> = number & { readonly [idBrand]: K };

export type CycleId = Id<"Cycle">;
export type CategoryId = Id<"Category">;
export type RecurringCostId = Id<"RecurringCost">;
export type SettlementId = Id<"Settlement">;
export type ExpenseId = Id<"Expense">;
export type DebitTopUpId = Id<"DebitTopUp">;
export type BudgetBoxId = Id<"BudgetBox">;
export type CardId = Id<"Card">;

export type IdError = { readonly type: "InvalidId"; readonly value: number };

export const Id = {
  of: <K extends string>(n: number): Result<Id<K>, IdError> =>
    Number.isSafeInteger(n) && n >= 1
      ? Result.ok(n as Id<K>)
      : Result.err({ type: "InvalidId", value: n }),
};
