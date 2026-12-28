import { and, desc, eq } from "drizzle-orm";
import type { RecordRepository } from "../../usecase/ports";
import type { Database } from "../client";
import { writeDate, writeInstant } from "../column-codec";
import { expenses } from "../schema";
import { readExpense } from "./expense-repository";

export const recordRepository = (db: Database): RecordRepository => ({
  async findExpense(cycle, id) {
    const [row] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.cycleId, cycle.id)));
    return row ? readExpense(row) : null;
  },
  async listExpenses(cycle) {
    const rows = await db
      .select()
      .from(expenses)
      .where(eq(expenses.cycleId, cycle.id))
      .orderBy(desc(expenses.occurredOn), desc(expenses.id));
    return rows.map(readExpense);
  },
  async updateExpense(cycle, id, patch, now) {
    const [row] = await db
      .update(expenses)
      .set({
        ...(patch.occurredOn !== undefined ? { occurredOn: writeDate(patch.occurredOn) } : {}),
        ...(patch.spent !== undefined
          ? { amount: patch.spent.amount, pointsUsed: patch.spent.pointsUsed }
          : {}),
        ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
        ...(patch.memo !== undefined ? { memo: patch.memo } : {}),
        ...(patch.fromSavings !== undefined ? { fromSavings: Number(patch.fromSavings) } : {}),
        updatedAt: writeInstant(now),
      })
      .where(and(eq(expenses.id, id), eq(expenses.cycleId, cycle.id)))
      .returning();
    return row ? readExpense(row) : null;
  },
  async deleteExpense(cycle, id) {
    const rows = await db
      .delete(expenses)
      .where(and(eq(expenses.id, id), eq(expenses.cycleId, cycle.id)))
      .returning({ id: expenses.id });
    return rows.length > 0;
  },
});
