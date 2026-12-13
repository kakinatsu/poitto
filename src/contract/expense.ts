import { z } from "zod";
import { positiveInputAmount } from "./amount";
import { instant, plainDate } from "./calendar";
import { entityId, entityIdParam } from "./id";
import { PaymentKind } from "./payment-kind";
import { optionalText } from "./text";

/** 登録経路（schema §4.2） */
export const ExpenseSource = z.enum(["web", "shortcut"]);
export type ExpenseSource = z.infer<typeof ExpenseSource>;

/** 応答の支出（schema §4.2） */
export const Expense = z.strictObject({
  id: entityId,
  createdAt: instant,
  occurredOn: plainDate,
  amount: positiveInputAmount,
  categoryId: entityId,
  paymentKind: PaymentKind,
  memo: optionalText,
  source: ExpenseSource,
});
export type Expense = z.infer<typeof Expense>;

/** GET /api/expenses。今のサイクルの支出 */
export const ListExpensesResponse = z.strictObject({ expenses: z.array(Expense) });
export type ListExpensesResponse = z.infer<typeof ListExpensesResponse>;

/**
 * POST /api/expenses（要件 §5.2）。
 * paymentKind を省略するとカテゴリの既定、occurredOn を省略すると登録日（JST）になる。
 * 発生日の範囲（今のサイクルの開始日〜今日）は、今の状態で決まるので、ここでは確かめない（domain-design §3.2）
 */
export const RecordExpenseRequest = z.strictObject({
  amount: positiveInputAmount,
  categoryId: entityId,
  paymentKind: PaymentKind.optional(),
  occurredOn: plainDate.optional(),
  memo: optionalText.optional(),
});
export type RecordExpenseRequest = z.infer<typeof RecordExpenseRequest>;

export const RecordExpenseResponse = Expense;
export type RecordExpenseResponse = z.infer<typeof RecordExpenseResponse>;

/** PATCH・DELETE /api/expenses/:id のパス */
export const ExpenseParams = z.strictObject({ id: entityIdParam });
export type ExpenseParams = z.infer<typeof ExpenseParams>;

/**
 * PATCH /api/expenses/:id。送った項目だけを変える。項目が 1 つも無い要求は拒む。
 * memo に null か空文字を送ると、メモを消す。カテゴリだけを変えても、支払方法は変えない
 */
export const EditExpenseRequest = z
  .strictObject({
    amount: positiveInputAmount.optional(),
    categoryId: entityId.optional(),
    paymentKind: PaymentKind.optional(),
    occurredOn: plainDate.optional(),
    memo: optionalText.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0);
export type EditExpenseRequest = z.infer<typeof EditExpenseRequest>;

export const EditExpenseResponse = Expense;
export type EditExpenseResponse = z.infer<typeof EditExpenseResponse>;
