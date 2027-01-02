import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { SettlementRepository } from "../../usecase/ports";
import { type Database, failedWith } from "../client";
import { readId, writeInstant } from "../column-codec";
import {
  cycleBudgetBoxes,
  cycles,
  expenses,
  settings,
  settlementBalances,
  settlementCostLines,
  settlements,
  settlementTransfers,
  settlementUnreflectedCosts,
} from "../schema";
import { sweepRuleColumns } from "../settings-row";
import { readTransfer, writeBalances, writeCostLines } from "../settlement-draft-row";
import { readBudgetLeftover, selectBoxSpending } from "./budget-leftover-query";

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
      originalLines,
      balances,
      unreflectedCosts,
      atChangeCount,
      nextBoxes,
      payMonth,
      nextVariableBudget,
      result,
      now,
    }) {
      const { cycle } = context;
      const time = writeInstant(now);
      const allocation = result.allocation;
      const rule = sweepRuleColumns(context.settings.sweepRule);
      const nextBoxesJson = JSON.stringify(
        nextBoxes.map((box) => ({
          budgetBoxId: box.budgetBoxId,
          kind: box.kind,
          dailyAmount: box.kind === "weekday" ? box.dailyAmount : null,
          cycleAmount: box.cycleAmount,
        })),
      );
      const outflowsJson = JSON.stringify(
        context.checkedOutflows.map((entry) => ({
          id: entry.id,
          kind: entry.transfer.kind,
          amount: entry.transfer.amount,
          checkedAt: writeInstant(entry.checkedAt),
        })),
      );
      const condition = and(
        eq(settlements.id, draft.id),
        eq(settlements.status, "draft"),
        eq(settlements.cycleId, cycle.id),
      );
      // 検証した入力と現在の設定・マスタ版・前回振替チェック状態を突き合わせ、途中の割り込みで古い計算を保存しない。
      const current = db
        .select({ id: settlements.id })
        .from(settlements)
        .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
        .innerJoin(settings, eq(settings.id, 1))
        .where(
          and(
            condition,
            isNull(cycles.closedAt),
            eq(settings.budgetBoxRevision, context.budgetBoxRevision),
            eq(settings.recurringCostRevision, context.recurringCostRevision),
            eq(settings.cardRevision, context.cardRevision),
            sql`(SELECT count(*) FROM settlement_cost_lines WHERE settlement_id=${draft.id}) = ${originalLines.length}
              AND NOT EXISTS (
                SELECT sort_order, source, recurring_cost_id, rule_kind, cost_group, charge_day,
                  renewal_month, annual_amount, interval_months, renewal_year, name, amount, confirmed, edited
                FROM settlement_cost_lines WHERE settlement_id=${draft.id}
                EXCEPT
                SELECT key, value ->> '$.source', value ->> '$.recurringCostId', value ->> '$.ruleKind',
                  value ->> '$.costGroup', value ->> '$.chargeDay', value ->> '$.renewalMonth',
                  value ->> '$.annualAmount', value ->> '$.intervalMonths', value ->> '$.renewalYear',
                  value ->> '$.name', value ->> '$.amount',
                  value ->> '$.confirmed', value ->> '$.edited'
                FROM json_each(${writeCostLines(originalLines)})
              )`,
            sql`(SELECT count(*) FROM settlement_balances WHERE settlement_id=${draft.id}) = ${5 + balances.cards.length}
              AND NOT EXISTS (
                SELECT place, card_id, name, amount FROM settlement_balances WHERE settlement_id=${draft.id}
                EXCEPT
                SELECT value ->> '$.place', value ->> '$.cardId', value ->> '$.name', value ->> '$.amount'
                FROM json_each(${writeBalances(balances)})
              )`,
            sql`(SELECT count(*) FROM settlement_unreflected_costs WHERE settlement_id=${draft.id}) = ${unreflectedCosts.length}
              AND NOT EXISTS (
                SELECT recurring_cost_id FROM settlement_unreflected_costs WHERE settlement_id=${draft.id}
                EXCEPT
                SELECT value FROM json_each(${JSON.stringify(unreflectedCosts)})
              )`,
            sql`(SELECT id FROM settlements WHERE status='completed' ORDER BY completed_at DESC, id DESC LIMIT 1) IS ${context.previousSettlementId}
              AND (SELECT count(*) FROM settlement_transfers
                WHERE settlement_id = coalesce(${context.previousSettlementId}, -1)
                  AND checked_at IS NOT NULL
                  AND kind IN ('savings', 'extra_repayment', 'savings_withdrawal')) = ${context.checkedOutflows.length}
              AND NOT EXISTS (
                SELECT id, kind, amount, checked_at FROM settlement_transfers
                WHERE settlement_id = coalesce(${context.previousSettlementId}, -1)
                  AND checked_at IS NOT NULL
                  AND kind IN ('savings', 'extra_repayment', 'savings_withdrawal')
                EXCEPT
                SELECT value ->> '$.id', value ->> '$.kind', value ->> '$.amount', value ->> '$.checkedAt'
                FROM json_each(${outflowsJson})
              )`,
            sql`${settlements.salary} IS ${draft.salary}
              AND ${settlements.extraIncome} = ${draft.extraIncome}
              AND ${settlements.extraIncomeMemo} IS ${draft.extraIncomeMemo}
              AND ${settlements.balancesChangeCount} IS ${atChangeCount}
              AND ${settings.payday} = ${context.settings.payday}
              AND ${settings.reminderOffsetDays} = ${context.settings.reminderOffsetDays}
              AND ${settings.sweepRule} = ${context.settings.sweepRule.kind}
              AND ${settings.sweepRepayLabel} IS ${rule.sweepRepayLabel}
              AND ${settings.sweepRepayFixed} IS ${rule.sweepRepayFixed}
              AND ${settings.sweepRepayRatioBp} IS ${rule.sweepRepayRatioBp}`,
          ),
        );
      const target = sql`(SELECT s.id FROM settlements s JOIN cycles c ON c.id=s.cycle_id WHERE s.id=${draft.id} AND s.status='draft' AND c.closed_at=${time})`;
      try {
        const [, , , , , , completed, insertedTransfers, boxRows] = await db.batch([
          db
            .update(cycles)
            .set({ closedAt: time })
            .where(sql`${cycles.id} = ${cycle.id} AND (${current}) IS NOT NULL`),
          db
            .delete(settlementCostLines)
            .where(sql`${settlementCostLines.settlementId} = ${target}`),
          db.insert(settlementCostLines).select(
            sql`SELECT NULL, s.id, j.value ->> '$.source', j.value ->> '$.recurringCostId', j.value ->> '$.ruleKind',
              j.value ->> '$.costGroup', j.value ->> '$.name', j.value ->> '$.chargeDay', j.value ->> '$.renewalMonth',
              j.value ->> '$.annualAmount', j.value ->> '$.amount',
              j.value ->> '$.confirmed', j.value ->> '$.edited', j.key,
              j.value ->> '$.intervalMonths', j.value ->> '$.renewalYear'
            FROM settlements s CROSS JOIN json_each(${writeCostLines(draft.costLines)}) j
            WHERE s.id = ${target}`,
          ),
          db.insert(settlementTransfers).select(
            sql`SELECT NULL, s.id, j.value ->> '$.kind', j.value ->> '$.label', j.value ->> '$.amount', NULL, j.key
            FROM settlements s JOIN cycles c ON c.id=s.cycle_id CROSS JOIN json_each(${JSON.stringify(result.transfers)}) j
            WHERE s.id=${draft.id} AND s.status='draft' AND c.closed_at=${time}`,
          ),
          db.insert(cycles).select(
            sql`SELECT NULL, ${time}, ${result.netBalance}, 0, NULL, 0
            FROM settlements s JOIN cycles c ON c.id=s.cycle_id
            WHERE s.id=${draft.id} AND s.status='draft' AND c.closed_at=${time}`,
          ),
          db.insert(cycleBudgetBoxes).select(
            sql`SELECT next_c.id, j.value ->> '$.budgetBoxId', j.value ->> '$.kind', j.value ->> '$.dailyAmount', j.value ->> '$.cycleAmount'
            FROM cycles next_c
            JOIN settlements s ON s.id=${draft.id} AND s.status='draft'
            JOIN cycles prev_c ON prev_c.id=s.cycle_id AND prev_c.closed_at=${time}
            CROSS JOIN json_each(${nextBoxesJson}) j
            WHERE next_c.closed_at IS NULL`,
          ),
          db
            .update(settlements)
            .set({
              status: "completed",
              currentStep: 5,
              completedAt: time,
              payMonth: payMonth === null ? null : payMonth.year * 100 + payMonth.month,
              nextVariableBudget,
              netBalance: result.netBalance,
              chargedCostTotal: result.chargedCostTotal,
              previousOutflow: result.previousOutflow,
              expectedNetBalance: result.expectedNetBalance,
              unrecordedAmount: result.unrecordedAmount,
              flowSweep: result.flowSweep,
              mainRequired: result.mainRequired,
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
          db
            .select()
            .from(settlementTransfers)
            .where(eq(settlementTransfers.settlementId, draft.id))
            .orderBy(asc(settlementTransfers.sortOrder), asc(settlementTransfers.id)),
          selectBoxSpending(db, eq(cycleBudgetBoxes.cycleId, cycle.id)),
        ]);
        if (completed.length === 0) return null;
        return {
          transfers: insertedTransfers.map(readTransfer),
          budgetLeftover: readBudgetLeftover(boxRows, cycle.id, result.unrecordedAmount),
        };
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
        const [, , , , , removed] = await db.batch([
          db
            .delete(settlementCostLines)
            .where(sql`${settlementCostLines.settlementId} = (${nextDraft})`),
          db
            .delete(settlementBalances)
            .where(sql`${settlementBalances.settlementId} = (${nextDraft})`),
          db
            .delete(settlementUnreflectedCosts)
            .where(sql`${settlementUnreflectedCosts.settlementId} = (${nextDraft})`),
          db.delete(settlements).where(sql`${settlements.id} = (${nextDraft})`),
          db.delete(cycleBudgetBoxes).where(sql`${cycleBudgetBoxes.cycleId} = (${next})`),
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
              currentStep: 4,
              nextVariableBudget: null,
              netBalance: null,
              chargedCostTotal: null,
              previousOutflow: null,
              expectedNetBalance: null,
              unrecordedAmount: null,
              flowSweep: null,
              mainRequired: null,
              totalSweep: null,
              debitRefill: null,
              extraRepayment: null,
              savings: null,
              completedAt: null,
              payMonth: null,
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
