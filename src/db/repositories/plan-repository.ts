import { Result } from "better-result";
import { asc, desc, eq, isNull, sql } from "drizzle-orm";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { ConfirmedCostLine } from "../../domain/recurring-cost/cost-line";
import type { PlanRepository, PlanSnapshot } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  nonNull,
  readBounded,
  readInputAmount,
  readInstant,
  readYen,
  writeInstant,
} from "../column-codec";
import {
  budgetBoxes,
  cycles,
  expenses,
  recurringCosts,
  settings,
  settlementCostLines,
  settlements,
} from "../schema";
import { readSettings } from "../settings-row";
import { readCostLine } from "../settlement-draft-row";
import { readBudgetBox } from "./budget-box-repository";
import { readRecurringCostEntry } from "./recurring-cost-repository";

const prevSettlementSubquery = sql`(SELECT id FROM settlements WHERE status='completed' ORDER BY completed_at DESC, id DESC LIMIT 1)`;
const prevCycleSubquery = sql`(SELECT cycle_id FROM settlements WHERE status='completed' ORDER BY completed_at DESC, id DESC LIMIT 1)`;

const readConfirmedLine = (row: typeof settlementCostLines.$inferSelect): ConfirmedCostLine => {
  const parsed = readCostLine(row);
  if (parsed.state !== "confirmed") {
    throw new Error("完了した精算に未確定の行があります");
  }
  return parsed;
};

export const planRepository = (db: Database): PlanRepository => ({
  async load(): Promise<PlanSnapshot | null> {
    const [
      settingsRows,
      cycleRows,
      boxRows,
      costRows,
      prevSettlementRows,
      prevCostLineRows,
      prevExpenseRows,
    ] = await db.batch([
      db.select().from(settings).limit(1),
      db
        .select({ startedAt: cycles.startedAt })
        .from(cycles)
        .where(isNull(cycles.closedAt))
        .limit(1),
      db.select().from(budgetBoxes).orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id)),
      db
        .select()
        .from(recurringCosts)
        .orderBy(asc(recurringCosts.sortOrder), asc(recurringCosts.id)),
      db
        .select({
          startedAt: sql<string>`${cycles.startedAt}`.as("cycle_started_at"),
          completedAt: settlements.completedAt,
          salary: settlements.salary,
          unrecordedAmount: settlements.unrecordedAmount,
        })
        .from(settlements)
        .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
        .where(eq(settlements.status, "completed"))
        .orderBy(desc(settlements.completedAt), desc(settlements.id))
        .limit(1),
      db
        .select()
        .from(settlementCostLines)
        .where(sql`${settlementCostLines.settlementId} = ${prevSettlementSubquery}`)
        .orderBy(asc(settlementCostLines.sortOrder), asc(settlementCostLines.id)),
      db
        .select({
          total: sql<number>`coalesce(sum(${expenses.amount}), 0)`,
          fromSavings: sql<number>`coalesce(sum(CASE WHEN ${expenses.fromSavings} = 1 THEN ${expenses.amount} ELSE 0 END), 0)`,
        })
        .from(expenses)
        .where(sql`${expenses.cycleId} = ${prevCycleSubquery}`),
    ]);

    const settingsRow = settingsRows[0];
    if (settingsRow === undefined) {
      return null;
    }
    const cycleRow = cycleRows[0];
    if (cycleRow === undefined) {
      throw new Error("設定はあるが、開いているサイクルがありません");
    }

    const prev = prevSettlementRows[0];
    const previousSettlement =
      prev === undefined
        ? null
        : (() => {
            const expenseRow = onlyRow(prevExpenseRows, "plan previous expenses");
            return {
              startedOn: PlainDate.fromInstant(readInstant(prev.startedAt, "cycles.started_at")),
              completedOn: PlainDate.fromInstant(
                readInstant(
                  nonNull(prev.completedAt, "settlements.completed_at"),
                  "settlements.completed_at",
                ),
              ),
              salary: readInputAmount(
                nonNull(prev.salary, "settlements.salary"),
                "settlements.salary",
              ),
              costLines: prevCostLineRows.map(readConfirmedLine),
              expenseTotal: readBounded(expenseRow.total, "expenses.amount"),
              fromSavingsTotal: readBounded(expenseRow.fromSavings, "expenses.amount"),
              unrecordedAmount: readYen(
                nonNull(prev.unrecordedAmount, "settlements.unrecorded_amount"),
                "settlements.unrecorded_amount",
              ),
            };
          })();

    return {
      settings: readSettings(settingsRow),
      budgetBoxRevision: settingsRow.budgetBoxRevision,
      cycleStartedAt: readInstant(cycleRow.startedAt, "cycles.started_at"),
      budgetBoxes: boxRows.map(readBudgetBox),
      recurringCosts: costRows.map(readRecurringCostEntry),
      previousSettlement,
    };
  },

  async save(write) {
    // 給料の見込みと枠の額を 1 回のバッチで更新し、版が古ければトリガーでバッチ全体を取り消す。
    const updateSettings = db
      .update(settings)
      .set({
        defaultSalary: write.defaultSalary,
        budgetBoxRevision: write.revision + 1,
        updatedAt: writeInstant(write.now),
      })
      .where(eq(settings.id, 1));
    const updateBoxes = write.budgetBoxes.map((box) =>
      db.update(budgetBoxes).set({ amount: box.amount }).where(eq(budgetBoxes.id, box.id)),
    );
    try {
      await db.batch([updateSettings, ...updateBoxes]);
    } catch (error) {
      if (failedWith(error, "budget_boxes_changed")) {
        return Result.err({ type: "BudgetBoxesChanged" });
      }
      throw error;
    }
    return Result.ok(undefined);
  },
});
