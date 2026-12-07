import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { Expense } from "../../domain/expense/expense";
import type { ExpenseRepository } from "../../usecase/ports";
import { type Database, onlyRow } from "../client";
import {
  readBounded,
  readDate,
  readId,
  readOptionalText,
  readPositiveInputAmount,
  writeDate,
  writeInstant,
} from "../column-codec";
import { expenses } from "../schema";

type ExpenseRow = typeof expenses.$inferSelect;

export const readExpense = (row: ExpenseRow): Expense => ({
  id: readId<"Expense">(row.id, "expenses.id"),
  cycleId: readId<"Cycle">(row.cycleId, "expenses.cycle_id"),
  occurredOn: readDate(row.occurredOn, "expenses.occurred_on"),
  amount: readPositiveInputAmount(row.amount, "expenses.amount"),
  categoryId: readId<"Category">(row.categoryId, "expenses.category_id"),
  paymentKind: row.paymentKind,
  memo: readOptionalText(row.memo, "expenses.memo"),
  source: row.source,
});

/** 合計（無ければ 0）。SQLite の sum は行が無いと NULL を返すので、total を使う（実数で返るので整数に戻す） */
export const amountTotal = sql<number>`cast(total(${expenses.amount}) as integer)`;

/**
 * 暦週（月〜日）の終わりの日。SQLite の date() は 9999-12-31 を超えると NULL を返すので、
 * 暦日の範囲の上限（domain-design §2）で打ち切る。打ち切らないと、最終週（9999-12-27〜）の支出が集計から漏れる。
 * 週の合計を出す 2 か所（記録時の上限の確認と、ダッシュボードの 1日キャップ）で、同じ境界を使う
 */
export const weekEnd = (weekStart: string) =>
  sql<string>`coalesce(date(${weekStart}, '+6 days'), '9999-12-31')`;

export const expenseRepository = (db: Database): ExpenseRepository => ({
  async cycleTotal(cycleId) {
    const rows = await db
      .select({ total: amountTotal })
      .from(expenses)
      .where(eq(expenses.cycleId, cycleId));
    return readBounded(onlyRow(rows, "cycle total").total, "sum(expenses.amount)");
  },

  async weekTotal(weekStart) {
    const start = writeDate(weekStart);
    // 週の終わりは SQLite の date() で求める。9999 年の最後の週でも失敗しない
    const rows = await db
      .select({ total: amountTotal })
      .from(expenses)
      .where(and(gte(expenses.occurredOn, start), lte(expenses.occurredOn, weekEnd(start))));
    return readBounded(onlyRow(rows, "week total").total, "sum(expenses.amount)");
  },

  async insert(expense, now) {
    const at = writeInstant(now);
    const rows = await db
      .insert(expenses)
      .values({
        cycleId: expense.cycleId,
        occurredOn: writeDate(expense.occurredOn),
        amount: expense.amount,
        categoryId: expense.categoryId,
        paymentKind: expense.paymentKind,
        memo: expense.memo,
        source: expense.source,
        createdAt: at,
        updatedAt: at,
      })
      .returning();
    return readExpense(onlyRow(rows, "insert expenses"));
  },
});
