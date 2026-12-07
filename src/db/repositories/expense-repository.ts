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
      .where(
        and(
          gte(expenses.occurredOn, start),
          lte(expenses.occurredOn, sql`date(${start}, '+6 days')`),
        ),
      );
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
