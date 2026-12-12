import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { Instant } from "../../domain/calendar/instant";
import type { Expense, NewExpense } from "../../domain/expense/expense";
import type { ExpenseRepository } from "../../usecase/ports";
import { type Database, onlyRow } from "../client";
import {
  readBounded,
  readDate,
  readId,
  readInstant,
  readOptionalText,
  readPositiveInputAmount,
  readText,
  writeDate,
  writeInstant,
} from "../column-codec";
import { categories, expenses } from "../schema";

type ExpenseRow = typeof expenses.$inferSelect;

export const readExpense = (row: ExpenseRow): Expense => ({
  id: readId<"Expense">(row.id, "expenses.id"),
  createdAt: readInstant(row.createdAt, "expenses.created_at"),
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

const expenseValues = (expense: NewExpense, now: Instant) => ({
  cycleId: expense.cycleId,
  occurredOn: writeDate(expense.occurredOn),
  amount: expense.amount,
  categoryId: expense.categoryId,
  paymentKind: expense.paymentKind,
  memo: expense.memo,
  source: expense.source,
  createdAt: writeInstant(now),
  updatedAt: writeInstant(now),
});

const readShortcutRows = (db: Database, clientRequestId: string | null) =>
  db
    .select({ expense: expenses, categoryName: categories.name })
    .from(expenses)
    .innerJoin(categories, eq(expenses.categoryId, categories.id))
    .where(sql`${expenses.clientRequestId} = ${clientRequestId}`);
const readShortcutRecord = (row: { expense: ExpenseRow; categoryName: string }) => ({
  expense: readExpense(row.expense),
  categoryName: readText(row.categoryName, "categories.name"),
});

export const expenseRepository = (db: Database): ExpenseRepository => ({
  async findShortcutByRequestId(clientRequestId) {
    const [row] = await readShortcutRows(db, clientRequestId);
    return row === undefined ? null : readShortcutRecord(row);
  },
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
    const rows = await db.insert(expenses).values(expenseValues(expense, now)).returning();
    return readExpense(onlyRow(rows, "insert expenses"));
  },

  async insertShortcut(expense, clientRequestId, now) {
    const rows = await db
      .insert(expenses)
      .values({ ...expenseValues(expense, now), clientRequestId })
      .onConflictDoNothing({ target: expenses.clientRequestId })
      .returning();
    const [row] = rows;
    if (row !== undefined) {
      return { expense: readExpense(row), duplicated: false };
    }
    // この INSERT が何も返さないのは、対象の UNIQUE 制約に当たったときだけ。
    // NULL は UNIQUE と衝突しない。行が戻らない場合だけ既存行を 1 件読み直す。
    const existing = await readShortcutRows(db, clientRequestId);
    return {
      ...readShortcutRecord(onlyRow(existing, "shortcut expense conflict")),
      duplicated: true,
    };
  },
});
