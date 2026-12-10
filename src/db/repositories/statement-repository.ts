import { and, eq } from "drizzle-orm";
import { Yen } from "../../domain/money/yen";
import type { StatementRepository } from "../../usecase/ports";
import type { Database } from "../client";
import {
  readDate,
  readOptionalText,
  readPositiveInputAmount,
  readText,
  valid,
} from "../column-codec";
import { categories, cycles, debitTopUps, expenses, settlements } from "../schema";

const entry = (row: { date: string; memo: string | null; amount: number }) => ({
  date: readDate(row.date, "occurred_on"),
  memo: readOptionalText(row.memo, "memo"),
  amount: readPositiveInputAmount(row.amount, "amount"),
});

export const statementRepository = (db: Database): StatementRepository => ({
  async load(id) {
    const [cycle, spending, transfers, completed] = await db.batch([
      db.select({ id: cycles.id }).from(cycles).where(eq(cycles.id, id)),
      db
        .select({
          date: expenses.occurredOn,
          category: categories.name,
          memo: expenses.memo,
          amount: expenses.amount,
        })
        .from(expenses)
        .innerJoin(categories, eq(categories.id, expenses.categoryId))
        .where(eq(expenses.cycleId, id))
        .orderBy(expenses.occurredOn, expenses.id),
      db
        .select({
          date: debitTopUps.occurredOn,
          memo: debitTopUps.memo,
          amount: debitTopUps.amount,
        })
        .from(debitTopUps)
        .where(eq(debitTopUps.cycleId, id))
        .orderBy(debitTopUps.occurredOn, debitTopUps.id),
      db
        .select({
          unrecorded: settlements.unrecordedAmount,
          actual: settlements.externalActual,
          recorded: settlements.externalRecordedTotal,
        })
        .from(settlements)
        .where(and(eq(settlements.cycleId, id), eq(settlements.status, "completed"))),
    ]);
    if (cycle.length === 0) return null;
    const settlement = completed[0];
    // 完了済み行の 3 列は DB の CHECK で非 NULL。
    const adjustments =
      settlement === undefined
        ? null
        : {
            unrecorded: valid(Yen.of(Number(settlement.unrecorded)), "unrecorded_amount"),
            externalDifference: valid(
              Yen.of(Number(settlement.actual) - Number(settlement.recorded)),
              "external_actual - external_recorded_total",
            ),
          };
    return {
      rows: {
        expenses: spending.map((row) => ({
          ...entry(row),
          category: readText(row.category, "categories.name"),
        })),
        topUps: transfers.map(entry),
      },
      adjustments,
    };
  },
});
