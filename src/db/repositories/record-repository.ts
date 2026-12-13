import { and, desc, eq, sql } from "drizzle-orm";
import type { RecordRepository } from "../../usecase/ports";
import { type Database, onlyRow } from "../client";
import {
  readBounded,
  readDate,
  readId,
  readInstant,
  readOptionalText,
  readPositiveInputAmount,
  writeDate,
  writeInstant,
} from "../column-codec";
import { debitTopUps, expenses } from "../schema";
import { readExpense } from "./expense-repository";

const readTopUp = (row: typeof debitTopUps.$inferSelect) => ({
  id: readId<"DebitTopUp">(row.id, "debit_top_ups.id"),
  createdAt: readInstant(row.createdAt, "debit_top_ups.created_at"),
  cycleId: readId<"Cycle">(row.cycleId, "debit_top_ups.cycle_id"),
  occurredOn: readDate(row.occurredOn, "debit_top_ups.occurred_on"),
  memo: readOptionalText(row.memo, "debit_top_ups.memo"),
  amount: readPositiveInputAmount(row.amount, "debit_top_ups.amount"),
});

export const recordRepository = (db: Database): RecordRepository => ({
  async listExpenses(cycle) {
    const rows = await db
      .select()
      .from(expenses)
      .where(eq(expenses.cycleId, cycle.id))
      .orderBy(desc(expenses.occurredOn), desc(expenses.id));
    return rows.map(readExpense);
  },
  async findExpense(cycle, id) {
    const [row] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.cycleId, cycle.id), eq(expenses.id, id)));
    return row ? readExpense(row) : null;
  },
  async updateExpense(cycle, id, patch, now) {
    const [row] = await db
      .update(expenses)
      .set({
        ...patch,
        occurredOn: patch.occurredOn === undefined ? undefined : writeDate(patch.occurredOn),
        updatedAt: writeInstant(now),
      })
      .where(and(eq(expenses.cycleId, cycle.id), eq(expenses.id, id)))
      .returning();
    return row ? readExpense(row) : null;
  },
  async deleteExpense(cycle, id) {
    const rows = await db
      .delete(expenses)
      .where(and(eq(expenses.cycleId, cycle.id), eq(expenses.id, id)))
      .returning({ id: expenses.id });
    return rows.length === 1;
  },

  async listTopUps(cycle) {
    const rows = await db
      .select()
      .from(debitTopUps)
      .where(eq(debitTopUps.cycleId, cycle.id))
      .orderBy(desc(debitTopUps.occurredOn), desc(debitTopUps.id));
    return rows.map(readTopUp);
  },
  async findTopUp(cycle, id) {
    const [row] = await db
      .select()
      .from(debitTopUps)
      .where(and(eq(debitTopUps.cycleId, cycle.id), eq(debitTopUps.id, id)));
    return row ? readTopUp(row) : null;
  },
  async updateTopUp(cycle, id, patch, now) {
    const [row] = await db
      .update(debitTopUps)
      .set({
        ...patch,
        occurredOn: patch.occurredOn === undefined ? undefined : writeDate(patch.occurredOn),
        updatedAt: writeInstant(now),
      })
      .where(and(eq(debitTopUps.cycleId, cycle.id), eq(debitTopUps.id, id)))
      .returning();
    return row ? readTopUp(row) : null;
  },
  async deleteTopUp(cycle, id) {
    const rows = await db
      .delete(debitTopUps)
      .where(and(eq(debitTopUps.cycleId, cycle.id), eq(debitTopUps.id, id)))
      .returning({ id: debitTopUps.id });
    return rows.length === 1;
  },

  async insertTopUp(cycle, values, now) {
    const timestamp = writeInstant(now);
    const rows = await db
      .insert(debitTopUps)
      .values({
        ...values,
        cycleId: cycle.id,
        occurredOn: writeDate(values.occurredOn),
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .returning();
    return readTopUp(onlyRow(rows, "insert debit_top_ups"));
  },
  async topUpTotal(cycle) {
    const rows = await db
      .select({ total: sql<number>`cast(total(${debitTopUps.amount}) as integer)` })
      .from(debitTopUps)
      .where(eq(debitTopUps.cycleId, cycle.id));
    return readBounded(onlyRow(rows, "top up total").total, "sum(debit_top_ups.amount)");
  },
});
