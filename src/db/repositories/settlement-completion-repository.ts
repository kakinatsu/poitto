import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { SettlementRepository } from "../../usecase/ports";
import { type Database, failedWith } from "../client";
import { readId, writeInstant } from "../column-codec";
import {
  cycles,
  debitTopUps,
  expenses,
  settings,
  settlementCostLines,
  settlements,
  settlementTransfers,
} from "../schema";
import { sweepRuleColumns } from "../settings-row";
import { writeCostLines } from "../settlement-draft-row";

export const settlementCompletionRepository = (
  db: Database,
): Pick<SettlementRepository, "complete" | "undo" | "latestUndoContext"> => {
  const latest = db
    .select({ id: settlements.id })
    .from(settlements)
    .where(eq(settlements.status, "completed"))
    .orderBy(desc(settlements.completedAt), desc(settlements.id))
    .limit(1);
  return {
    async complete({
      context,
      draft,
      result,
      now,
      originalLines,
      ready,
      debitChangeCount,
      recordedTotal,
    }) {
      const { cycle } = context;
      const budget = context.settings.variableBudget;
      const time = writeInstant(now);
      const allocation = result.allocation;
      const rule = sweepRuleColumns(context.settings.sweepRule);
      const condition = and(
        eq(settlements.id, draft.id),
        eq(settlements.status, "draft"),
        eq(settlements.cycleId, cycle.id),
      );
      // 検証した入力と現在の設定を突き合わせ、途中の再入力や設定変更でも古い計算を保存しない。
      const current = db
        .select({ id: settlements.id })
        .from(settlements)
        .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
        .innerJoin(settings, eq(settings.id, 1))
        .where(
          and(
            condition,
            isNull(cycles.closedAt),
            eq(settings.recurringCostRevision, context.recurringCostRevision),
            sql`(SELECT count(*) FROM settlement_cost_lines WHERE settlement_id=${draft.id}) = ${originalLines.length}
              AND NOT EXISTS (SELECT sort_order,source,recurring_cost_id,rule_kind,cost_group,name,amount,confirmed,edited FROM settlement_cost_lines WHERE settlement_id=${draft.id}
                EXCEPT SELECT key,value ->> '$.source',value ->> '$.recurringCostId',value ->> '$.ruleKind',value ->> '$.costGroup',value ->> '$.name',value ->> '$.amount',value ->> '$.confirmed',value ->> '$.edited' FROM json_each(${writeCostLines(originalLines)}))`,
            sql`${settlements.salary} IS ${draft.salary} AND ${settlements.extraIncome} = ${draft.extraIncome} AND ${settlements.extraIncomeMemo} IS ${draft.extraIncomeMemo}
            AND ${settlements.debitActualBalance} IS ${ready.debitActualBalance} AND ${settlements.debitBalanceChangeCount} IS ${debitChangeCount}
            AND ${settlements.externalActual} IS ${ready.externalActual} AND ${settlements.externalRecordedTotal} IS ${recordedTotal}
            AND ${settings.variableBudget} = ${budget} AND ${settings.payday} = ${context.settings.payday}
            AND ${settings.sweepRule} = ${context.settings.sweepRule.kind} AND ${settings.sweepRepayLabel} IS ${rule.sweepRepayLabel}
            AND ${settings.sweepRepayFixed} IS ${rule.sweepRepayFixed} AND ${settings.sweepRepayRatioBp} IS ${rule.sweepRepayRatioBp}`,
          ),
        );
      const target = sql`(SELECT s.id FROM settlements s JOIN cycles c ON c.id=s.cycle_id WHERE s.id=${draft.id} AND s.status='draft' AND c.closed_at=${time})`;
      try {
        const [, , , inserted, , completed] = await db.batch([
          db
            .update(cycles)
            .set({ closedAt: time })
            .where(sql`${cycles.id} = ${cycle.id} AND (${current}) IS NOT NULL`),

          db
            .delete(settlementCostLines)
            .where(sql`${settlementCostLines.settlementId} = ${target}`)
            .returning({ id: settlementCostLines.id }),
          db
            .insert(settlementCostLines)
            .select(sql`SELECT NULL, s.id, j.value ->> '$.source', j.value ->> '$.recurringCostId', j.value ->> '$.ruleKind',
            j.value ->> '$.costGroup', j.value ->> '$.name', j.value ->> '$.amount', j.value ->> '$.confirmed', j.value ->> '$.edited', j.key
            FROM settlements s CROSS JOIN json_each(${writeCostLines(draft.costLines)}) j WHERE s.id = ${target}`),
          db
            .insert(settlementTransfers)
            .select(sql`SELECT NULL,s.id,j.value ->> '$.kind',j.value ->> '$.label',j.value ->> '$.amount',NULL,j.key
            FROM settlements s JOIN cycles c ON c.id=s.cycle_id CROSS JOIN json_each(${JSON.stringify(result.transfers)}) j
            WHERE s.id=${draft.id} AND s.status='draft' AND c.closed_at=${time}`)
            .returning({ id: settlementTransfers.id, sortOrder: settlementTransfers.sortOrder }),
          db
            .insert(cycles)
            .select(sql`SELECT NULL,${time},${budget},${budget},0,NULL,0 FROM settlements s JOIN cycles c ON c.id=s.cycle_id
            WHERE s.id=${draft.id} AND s.status='draft' AND c.closed_at=${time}`),
          db
            .update(settlements)
            .set({
              status: "completed",
              currentStep: 6,
              completedAt: time,
              nextVariableBudget: budget,
              debitSpent: result.debitSpent,
              unrecordedAmount: result.unrecordedAmount,
              mainSurplus: result.mainSurplus,
              variableSurplus: result.variableSurplus,
              totalSweep: result.totalSweep,
              debitRefill: result.debitRefill,
              extraRepayment: allocation.kind === "surplus" ? allocation.extraRepayment : 0,
              savings: allocation.kind === "surplus" ? allocation.savings : 0,
            })
            .where(
              and(
                condition,
                sql`EXISTS (SELECT 1 FROM cycles WHERE id=${cycle.id} AND closed_at=${time})`,
              ),
            )
            .returning({ id: settlements.id }),
        ]);
        if (completed.length === 0) return null;
        return inserted.sort((a, b) => a.sortOrder - b.sortOrder).map((row) => row.id);
      } catch (error) {
        if (failedWith(error, "settlement completion conflict")) return null;
        throw error;
      }
    },
    async latestUndoContext() {
      const [row] = await db
        .select({
          id: settlements.id,
          cycleId: settlements.cycleId,
          nextId: cycles.id,
          expenseCount: sql<number>`(SELECT count(*) FROM ${expenses} WHERE cycle_id=${cycles.id})`,
          topUpCount: sql<number>`(SELECT count(*) FROM ${debitTopUps} WHERE cycle_id=${cycles.id})`,
        })
        .from(settlements)
        .innerJoin(cycles, isNull(cycles.closedAt))
        .where(sql`${settlements.id} = (${latest})`);
      return row
        ? {
            target: {
              id: readId<"Settlement">(row.id, "settlements.id"),
              cycleId: readId<"Cycle">(row.cycleId, "settlements.cycle_id"),
            },
            nextCycleId: readId<"Cycle">(row.nextId, "cycles.id"),
            expenseCount: row.expenseCount,
            topUpCount: row.topUpCount,
          }
        : null;
    },
    async undo(plan, nextId) {
      const matching = sql`(${latest}) = ${plan.settlementId}`;
      const next = db
        .select({ id: cycles.id })
        .from(cycles)
        .where(and(eq(cycles.id, nextId), isNull(cycles.closedAt), matching));
      const nextDraft = db
        .select({ id: settlements.id })
        .from(settlements)
        .where(and(eq(settlements.status, "draft"), sql`${settlements.cycleId} = (${next})`));
      try {
        const [, , removed] = await db.batch([
          db
            .delete(settlementCostLines)
            .where(sql`${settlementCostLines.settlementId} = (${nextDraft})`),
          db.delete(settlements).where(sql`${settlements.id} = (${nextDraft})`),
          db.delete(cycles).where(sql`${cycles.id} = (${next})`).returning({ id: cycles.id }),
          db
            .update(cycles)
            .set({ closedAt: null })
            .where(
              and(
                eq(cycles.id, plan.reopenCycleId),
                matching,
                sql`NOT EXISTS (SELECT 1 FROM cycles WHERE closed_at IS NULL)`,
              ),
            ),
          db
            .delete(settlementTransfers)
            .where(
              and(
                eq(settlementTransfers.settlementId, plan.settlementId),
                matching,
                sql`EXISTS (SELECT 1 FROM cycles WHERE id=${plan.reopenCycleId} AND closed_at IS NULL)`,
              ),
            ),
          db
            .update(settlements)
            .set({
              status: "draft",
              currentStep: 5,
              nextVariableBudget: null,
              debitSpent: null,
              unrecordedAmount: null,
              mainSurplus: null,
              variableSurplus: null,
              totalSweep: null,
              debitRefill: null,
              extraRepayment: null,
              savings: null,
              completedAt: null,
            })
            .where(
              and(
                eq(settlements.id, plan.settlementId),
                matching,
                sql`EXISTS (SELECT 1 FROM cycles WHERE id=${plan.reopenCycleId} AND closed_at IS NULL)`,
              ),
            ),
        ]);
        return removed.length === 1;
      } catch (error) {
        if (failedWith(error, "FOREIGN KEY constraint failed")) return false;
        throw error;
      }
    },
  };
};
