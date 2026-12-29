import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount } from "./amount";
import { instant, plainDate } from "./calendar";
import { DashboardBox } from "./dashboard";
import { entityId, entityIdParam } from "./id";
import { optionalText } from "./text";

/** 登録経路（schema §4.3） */
export const ExpenseSource = z.enum(["web", "shortcut"]);
export type ExpenseSource = z.infer<typeof ExpenseSource>;

/** 応答の支出（schema §4.3） */
export const Expense = z.strictObject({
  id: entityId,
  createdAt: instant,
  occurredOn: plainDate,
  amount: nonNegativeInputAmount,
  pointsUsed: nonNegativeInputAmount,
  categoryId: entityId,
  memo: optionalText,
  fromSavings: z.boolean(),
  source: ExpenseSource,
});
export type Expense = z.infer<typeof Expense>;

/** GET /api/expenses。今のサイクルの支出 */
export const ListExpensesResponse = z.strictObject({ expenses: z.array(Expense) });
export type ListExpensesResponse = z.infer<typeof ListExpensesResponse>;

/**
 * POST /api/expenses（要件 §5.2、domain-design §7.1）。
 * pointsUsed を省略すると 0、occurredOn を省略すると登録日（JST）、fromSavings を省略すると false になる。
 * 支出額とポイントの合計が 0 なら 400 で拒む。
 * 発生日の範囲（今のサイクルの開始日〜今日）は、今の状態で決まるので、ここでは確かめない
 */
export const RecordExpenseRequest = z
  .strictObject({
    amount: nonNegativeInputAmount,
    pointsUsed: nonNegativeInputAmount.optional(),
    categoryId: entityId,
    occurredOn: plainDate.optional(),
    memo: optionalText.optional(),
    fromSavings: z.boolean().optional(),
  })
  .refine((req) => req.amount + (req.pointsUsed ?? 0) >= 1);
export type RecordExpenseRequest = z.infer<typeof RecordExpenseRequest>;

/** POST /api/expenses の応答。記録した支出と、その枠の残り・今月の貯金から出した額を返す（要件 §5.2、domain-design §7.1） */
export const RecordExpenseResponse = z.strictObject({
  expense: Expense,
  box: DashboardBox,
  fromSavingsTotal: boundedAmount,
});
export type RecordExpenseResponse = z.infer<typeof RecordExpenseResponse>;

/** PATCH・DELETE /api/expenses/:id のパス */
export const ExpenseParams = z.strictObject({ id: entityIdParam });
export type ExpenseParams = z.infer<typeof ExpenseParams>;

/**
 * PATCH /api/expenses/:id。送った項目だけを変える。項目が 1 つも無い要求と、
 * 1 つの要求の中で支出額とポイントをどちらも 0 にする要求は拒む（domain-design §7.4）。
 * 片方だけを 0 にして元の値との合計が 0 になる場合は、ユースケースで NothingSpent（422）にする
 */
export const EditExpenseRequest = z
  .strictObject({
    amount: nonNegativeInputAmount.optional(),
    pointsUsed: nonNegativeInputAmount.optional(),
    categoryId: entityId.optional(),
    occurredOn: plainDate.optional(),
    memo: optionalText.optional(),
    fromSavings: z.boolean().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0)
  .refine((patch) => !(patch.amount === 0 && patch.pointsUsed === 0));
export type EditExpenseRequest = z.infer<typeof EditExpenseRequest>;

export const EditExpenseResponse = Expense;
export type EditExpenseResponse = z.infer<typeof EditExpenseResponse>;
