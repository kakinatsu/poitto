import { and, asc, eq } from "drizzle-orm";
import { spentAmount } from "../../domain/expense/spent-amount";
import type { StatementData, StatementRepository } from "../../usecase/ports";
import type { Database } from "../client";
import {
  readDate,
  readFlag,
  readId,
  readInputAmount,
  readOptionalText,
  readText,
  readYen,
  valid,
} from "../column-codec";
import { categories, cycles, expenses, settlements } from "../schema";

export const statementRepository = (db: Database): StatementRepository => ({
  async load(cycleId): Promise<StatementData | null> {
    const [cycleRows, rows, settledRows] = await db.batch([
      db.select({ id: cycles.id }).from(cycles).where(eq(cycles.id, cycleId)),
      db
        .select({
          id: expenses.id,
          date: expenses.occurredOn,
          category: categories.name,
          memo: expenses.memo,
          amount: expenses.amount,
          pointsUsed: expenses.pointsUsed,
          fromSavings: expenses.fromSavings,
        })
        .from(expenses)
        .innerJoin(categories, eq(categories.id, expenses.categoryId))
        .where(eq(expenses.cycleId, cycleId))
        .orderBy(asc(expenses.occurredOn), asc(expenses.id)),
      db
        .select({ unrecordedAmount: settlements.unrecordedAmount })
        .from(settlements)
        .where(and(eq(settlements.cycleId, cycleId), eq(settlements.status, "completed"))),
    ]);
    if (cycleRows.length === 0) {
      return null;
    }
    const rawAdjustment = settledRows[0]?.unrecordedAmount;
    return {
      rows: rows.map((row) => ({
        id: readId<"Expense">(row.id, "expenses.id"),
        date: readDate(row.date, "expenses.occurred_on"),
        category: readText(row.category, "categories.name"),
        memo: readOptionalText(row.memo, "expenses.memo"),
        spent: valid(
          spentAmount(
            readInputAmount(row.amount, "expenses.amount"),
            readInputAmount(row.pointsUsed, "expenses.points_used"),
          ),
          "expenses.spent",
        ),
        fromSavings: readFlag(row.fromSavings, "expenses.from_savings"),
      })),
      adjustment:
        typeof rawAdjustment === "number"
          ? readYen(rawAdjustment, "settlements.unrecorded_amount")
          : null,
    };
  },
});
