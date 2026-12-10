import { and, desc, eq, isNull, type SQL, sql } from "drizzle-orm";
import type { SettlementRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import { readBounded, readId, readInputAmount, writeInstant } from "../column-codec";
import {
  cycles,
  debitTopUps,
  expenses,
  recurringCosts,
  settings,
  settlementCostLines,
  settlements,
} from "../schema";
import { readSettings } from "../settings-row";
import { readCostLine, readDraft, writeCostLines } from "../settlement-draft-row";
import { amountTotal } from "./expense-repository";
import { readRecurringCostEntry } from "./recurring-cost-repository";
import { settlementCompletionRepository } from "./settlement-completion-repository";
import { settlementHistoryRepository } from "./settlement-history-repository";
import { readOpenCycle } from "./setup-repository";

export const settlementRepository = (db: Database): SettlementRepository => {
  const openCycle = db.select({ id: cycles.id }).from(cycles).where(isNull(cycles.closedAt));
  const latestCompleted = db
    .select({ id: settlements.id })
    .from(settlements)
    .where(eq(settlements.status, "completed"))
    .orderBy(desc(settlements.completedAt), desc(settlements.id))
    .limit(1);
  const inOpenCycle = (
    id: typeof settlements.cycleId | typeof expenses.cycleId | typeof debitTopUps.cycleId,
  ) => sql`${id} = (${openCycle})`;
  const draftCondition = and(eq(settlements.status, "draft"), inOpenCycle(settlements.cycleId));
  const draftId = db.select({ id: settlements.id }).from(settlements).where(draftCondition);
  const externalSum = (cycleId: number) =>
    db
      .select({ total: amountTotal })
      .from(expenses)
      .where(and(eq(expenses.cycleId, cycleId), eq(expenses.paymentKind, "external")));

  const insertLines = (target: SQL, lines: Parameters<typeof writeCostLines>[0]) =>
    db.insert(settlementCostLines).select(sql`
      SELECT NULL, s.id, j.value ->> '$.source', j.value ->> '$.recurringCostId', j.value ->> '$.ruleKind',
        j.value ->> '$.costGroup', j.value ->> '$.name', j.value ->> '$.amount',
        j.value ->> '$.confirmed', j.value ->> '$.edited', j.key
      FROM settlements AS s CROSS JOIN json_each(${writeCostLines(lines)}) AS j WHERE s.id = (${target})`);

  return {
    ...settlementCompletionRepository(db),
    ...settlementHistoryRepository(db),
    async loadDraftContext() {
      const [
        settingsRows,
        cycleRows,
        draftRows,
        lines,
        master,
        latest,
        previousRows,
        totalsByKind,
        topUps,
        externalByCategory,
      ] = await db.batch([
        db.select().from(settings).where(eq(settings.id, 1)),
        db.select().from(cycles).where(isNull(cycles.closedAt)),
        db.select().from(settlements).where(draftCondition),
        db
          .select()
          .from(settlementCostLines)
          .where(sql`${settlementCostLines.settlementId} = (${draftId})`)
          .orderBy(settlementCostLines.sortOrder),
        db
          .select()
          .from(recurringCosts)
          .where(isNull(recurringCosts.archivedAt))
          .orderBy(recurringCosts.sortOrder, recurringCosts.id),
        latestCompleted,
        db
          .select()
          .from(settlementCostLines)
          .where(sql`${settlementCostLines.settlementId} = (${latestCompleted})`),
        db
          .select({ kind: expenses.paymentKind, total: amountTotal })
          .from(expenses)
          .where(inOpenCycle(expenses.cycleId))
          .groupBy(expenses.paymentKind),
        db
          .select({ total: sql<number>`cast(total(${debitTopUps.amount}) as integer)` })
          .from(debitTopUps)
          .where(inOpenCycle(debitTopUps.cycleId)),
        db
          .select({ categoryId: expenses.categoryId, total: amountTotal })
          .from(expenses)
          .where(and(inOpenCycle(expenses.cycleId), eq(expenses.paymentKind, "external")))
          .groupBy(expenses.categoryId)
          .orderBy(expenses.categoryId),
      ]);
      if (settingsRows.length === 0) {
        return null;
      }
      const cycle = readOpenCycle(onlyRow(cycleRows, "open cycle"));
      const draft = draftRows[0];
      const kindTotal = (kind: "debit" | "external") =>
        readBounded(
          totalsByKind.find((row) => row.kind === kind)?.total ?? 0,
          "sum(expenses.amount)",
        );
      const previous =
        latest.length === 0
          ? null
          : new Map(
              previousRows.flatMap((row) =>
                row.recurringCostId === null || row.amount === null
                  ? []
                  : [
                      [
                        readId<"RecurringCost">(
                          row.recurringCostId,
                          "settlement_cost_lines.recurring_cost_id",
                        ),
                        readInputAmount(row.amount, "previous settlement amount"),
                      ] as const,
                    ],
              ),
            );
      return {
        cycle,
        settings: readSettings(onlyRow(settingsRows, "settings")),
        draft: draft === undefined ? null : readDraft(draft, lines.map(readCostLine)),
        recurringCostRevision: onlyRow(settingsRows, "settings").recurringCostRevision,
        activeCosts: master.map(readRecurringCostEntry),
        previous,
        totals: {
          cycleId: cycle.id,
          debitRecordedTotal: kindTotal("debit"),
          externalRecordedTotal: kindTotal("external"),
          topUpTotal: readBounded(
            onlyRow(topUps, "top-up total").total,
            "sum(debit_top_ups.amount)",
          ),
        },
        externalByCategory: externalByCategory.map((row) => ({
          categoryId: readId<"Category">(row.categoryId, "expenses.category_id"),
          total: readBounded(row.total, "external total by category"),
        })),
      };
    },
    async startDraft(cycleId, lines, now) {
      try {
        await db.batch([
          db
            .insert(settlements)
            .values({ cycleId, status: "draft", currentStep: 1, startedAt: writeInstant(now) }),
          insertLines(
            sql`${db
              .select({ id: settlements.id })
              .from(settlements)
              .where(and(draftCondition, eq(settlements.cycleId, cycleId)))}`,
            lines,
          ),
        ]);
      } catch (error) {
        // Drizzle の外側のメッセージ（入力値を含む）ではなく D1 の制約エラーだけを見る。
        if (
          error instanceof Error &&
          failedWith(error.cause, "UNIQUE constraint failed: settlements.cycle_id")
        ) {
          return;
        }
        throw error;
      }
    },
    async saveDraft(id, cycleId, write) {
      const condition = and(
        eq(settlements.id, id),
        eq(settlements.cycleId, cycleId),
        draftCondition,
      );
      const target = sql`${db.select({ id: settlements.id }).from(settlements).where(condition)}`;
      // 後ろのステップに進んでから手前を修正しても再開位置は戻さない。
      const currentStep = sql`max(current_step, ${write.step + 1})`;
      const update = db.update(settlements);
      switch (write.step) {
        case 1: {
          const rows = await update
            .set({
              currentStep,
              salary: write.salary,
              extraIncome: write.extraIncome,
              extraIncomeMemo: write.extraIncomeMemo,
            })
            .where(condition)
            .returning({ id: settlements.id });
          return rows.length > 0;
        }
        case 2: {
          const [rows] = await db.batch([
            update.set({ currentStep }).where(condition).returning({ id: settlements.id }),
            db
              .delete(settlementCostLines)
              .where(sql`${settlementCostLines.settlementId} = (${target})`),
            insertLines(target, write.lines),
          ]);
          return rows.length > 0;
        }
        case 3: {
          const count = db
            .select({ count: cycles.debitChangeCount })
            .from(cycles)
            .where(eq(cycles.id, cycleId));
          const rows = await update
            .set({
              currentStep,
              debitActualBalance: write.balance,
              debitBalanceChangeCount: sql`(${count})`,
            })
            .where(condition)
            .returning({ id: settlements.id });
          return rows.length > 0;
        }
        case 4: {
          const rows = await update
            .set({
              currentStep,
              externalRecordedTotal: write.recordedTotal,
              externalActual: write.actual,
            })
            .where(and(condition, sql`(${externalSum(cycleId)}) = ${write.recordedTotal}`))
            .returning({ id: settlements.id });
          return rows.length > 0;
        }
      }
    },
  };
};
