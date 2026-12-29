import { eq, sql } from "drizzle-orm";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { Expense } from "../../domain/expense/expense";
import { spentAmount } from "../../domain/expense/spent-amount";
import type { NonEmptyText } from "../../domain/non-empty-text";
import type { ExpenseRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  readBounded,
  readDate,
  readFlag,
  readId,
  readInputAmount,
  readInstant,
  readOptionalText,
  readText,
  valid,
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
  spent: valid(
    spentAmount(
      readInputAmount(row.amount, "expenses.amount"),
      readInputAmount(row.pointsUsed, "expenses.points_used"),
    ),
    "expenses.spent",
  ),
  categoryId: readId<"Category">(row.categoryId, "expenses.category_id"),
  memo: readOptionalText(row.memo, "expenses.memo"),
  fromSavings: readFlag(row.fromSavings, "expenses.from_savings"),
  source: row.source,
});

export const weekEnd = (weekStart: PlainDate): PlainDate => {
  const end = PlainDate.addDays(weekStart, 6);
  return end.isOk() ? end.value : PlainDate.max;
};

export const expenseRepository = (db: Database): ExpenseRepository => {
  const findShortcutByRequestId = async (clientRequestId: NonEmptyText) => {
    const rows = await db
      .select({ expense: expenses, categoryName: categories.name })
      .from(expenses)
      .innerJoin(categories, eq(categories.id, expenses.categoryId))
      .where(eq(expenses.clientRequestId, clientRequestId))
      .limit(1);
    const row = rows[0];
    return row === undefined
      ? null
      : {
          expense: readExpense(row.expense),
          categoryName: readText(row.categoryName, "categories.name"),
        };
  };

  return {
    async cycleTotal(cycleId) {
      const rows = await db
        .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
        .from(expenses)
        .where(eq(expenses.cycleId, cycleId));
      return readBounded(onlyRow(rows, "cycleTotal").total, "expenses.amount");
    },
    async weekTotal(weekStart) {
      const start = writeDate(weekStart);
      const end = writeDate(weekEnd(weekStart));
      const rows = await db
        .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
        .from(expenses)
        .where(sql`${expenses.occurredOn} BETWEEN ${start} AND ${end}`);
      return readBounded(onlyRow(rows, "weekTotal").total, "expenses.amount");
    },
    async insert(expense, now) {
      const time = writeInstant(now);
      const rows = await db
        .insert(expenses)
        .values({
          cycleId: expense.cycleId,
          occurredOn: writeDate(expense.occurredOn),
          amount: expense.spent.amount,
          pointsUsed: expense.spent.pointsUsed,
          categoryId: expense.categoryId,
          memo: expense.memo,
          fromSavings: Number(expense.fromSavings),
          source: expense.source,
          createdAt: time,
          updatedAt: time,
        })
        .returning();
      return readExpense(onlyRow(rows, "insert expenses"));
    },
    findShortcutByRequestId,
    async insertShortcut(expense, clientRequestId, now) {
      const time = writeInstant(now);
      try {
        const rows = await db
          .insert(expenses)
          .values({
            cycleId: expense.cycleId,
            occurredOn: writeDate(expense.occurredOn),
            amount: expense.spent.amount,
            pointsUsed: expense.spent.pointsUsed,
            categoryId: expense.categoryId,
            memo: expense.memo,
            fromSavings: Number(expense.fromSavings),
            source: expense.source,
            clientRequestId,
            createdAt: time,
            updatedAt: time,
          })
          .returning();
        return { duplicated: false, expense: readExpense(onlyRow(rows, "insert shortcut")) };
      } catch (error) {
        if (
          clientRequestId !== null &&
          failedWith(error, "UNIQUE constraint failed: expenses.client_request_id")
        ) {
          const rows = await db
            .select({ expense: expenses, categoryName: categories.name })
            .from(expenses)
            .innerJoin(categories, eq(categories.id, expenses.categoryId))
            .where(eq(expenses.clientRequestId, clientRequestId))
            .limit(1);
          const row = onlyRow(rows, "find shortcut expense by client_request_id");
          return {
            duplicated: true,
            expense: readExpense(row.expense),
            categoryName: readText(row.categoryName, "categories.name"),
          };
        }
        throw error;
      }
    },
  };
};
