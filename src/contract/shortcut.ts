import { z } from "zod";
import { positiveInputAmount } from "./amount";
import { Expense } from "./expense";
import { name, optionalName, optionalText } from "./text";

/**
 * POST /api/shortcut/expenses（要件 §5.2、architecture §4.1、domain-design §7.1）。
 * 必須は金額だけ。発生日は常に登録日なので受け付けない（未知のキーとして 400）。
 * paymentKind や pointsUsed も未知のキーとして 400 で拒む。
 * カテゴリは名前で指定し、省略（空文字を含む）すると既定カテゴリになる
 */
export const ShortcutExpenseRequest = z.strictObject({
  amount: positiveInputAmount,
  category: optionalName.optional(),
  memo: optionalText.optional(),
  /** 二重送信を弾くための任意の ID。空文字は省略と同じ（schema 仮定 A4） */
  clientRequestId: optionalText.optional(),
});
export type ShortcutExpenseRequest = z.infer<typeof ShortcutExpenseRequest>;

/**
 * 応答。ショートカットの通知に出せるよう、カテゴリ名も返す。
 * 同じ clientRequestId の 2 回目は、登録せずに 1 回目の支出を返し、duplicated を true にする
 */
export const ShortcutExpenseResponse = z.strictObject({
  expense: Expense,
  categoryName: name,
  duplicated: z.boolean(),
});
export type ShortcutExpenseResponse = z.infer<typeof ShortcutExpenseResponse>;
