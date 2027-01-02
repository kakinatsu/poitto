import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Month, PlainMonth } from "../../domain/calendar/month";
import { type BoundedYen, Yen } from "../../domain/money/yen";
import type { ConfirmedCostLine } from "../../domain/recurring-cost/cost-line";
import { restoreDerivedTotals } from "../../domain/settlement/compute-settlement";
import type {
  CompletedSettlementList,
  SavedTransfer,
  SettlementRepository,
} from "../../usecase/ports";
import { type Database, onlyRow } from "../client";
import {
  nonNull,
  readBounded,
  readId,
  readInputAmount,
  readInstant,
  readOptionalText,
  readPositiveAmount,
  readYen,
  valid,
  writeInstant,
} from "../column-codec";
import {
  cycles,
  expenses,
  settlementBalances,
  settlementCostLines,
  settlements,
  settlementTransfers,
} from "../schema";
import { readBalances, readCostLine, readTransfer } from "../settlement-draft-row";
import { readBudgetLeftover, selectBoxSpending } from "./budget-leftover-query";

export const settlementHistoryRepository = (
  db: Database,
): Pick<SettlementRepository, "listCompleted" | "setTransferCheck"> => ({
  async listCompleted(): Promise<CompletedSettlementList> {
    const [rows, lineRows, balanceRows, transferRows, fromSavingsRows, boxRows] = await db.batch([
      db
        .select({
          settlement: settlements,
          startedAt: sql<string>`${cycles.startedAt}`.as("cycle_started_at"),
        })
        .from(settlements)
        .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
        .where(eq(settlements.status, "completed"))
        .orderBy(desc(settlements.completedAt), desc(settlements.id)),
      db
        .select({ line: settlementCostLines })
        .from(settlementCostLines)
        .innerJoin(settlements, eq(settlements.id, settlementCostLines.settlementId))
        .where(eq(settlements.status, "completed"))
        .orderBy(asc(settlementCostLines.sortOrder), asc(settlementCostLines.id)),
      db
        .select({ balance: settlementBalances })
        .from(settlementBalances)
        .innerJoin(settlements, eq(settlements.id, settlementBalances.settlementId))
        .where(eq(settlements.status, "completed"))
        .orderBy(asc(settlementBalances.id)),
      db
        .select({ transfer: settlementTransfers })
        .from(settlementTransfers)
        .innerJoin(settlements, eq(settlements.id, settlementTransfers.settlementId))
        .where(eq(settlements.status, "completed"))
        .orderBy(asc(settlementTransfers.sortOrder), asc(settlementTransfers.id)),
      db
        .select({
          cycleId: expenses.cycleId,
          total: sql<number>`coalesce(sum(${expenses.amount}), 0)`,
        })
        .from(expenses)
        .where(eq(expenses.fromSavings, 1))
        .groupBy(expenses.cycleId),
      selectBoxSpending(db),
    ]);

    const linesBySettlement = new Map<number, ConfirmedCostLine[]>();
    for (const { line: row } of lineRows) {
      const parsed = readCostLine(row);
      if (parsed.state !== "confirmed") {
        throw new Error("完了した精算に未確定の行があります");
      }
      const list = linesBySettlement.get(row.settlementId) ?? [];
      list.push(parsed);
      linesBySettlement.set(row.settlementId, list);
    }

    const balancesBySettlement = new Map<number, (typeof settlementBalances.$inferSelect)[]>();
    for (const { balance: row } of balanceRows) {
      const list = balancesBySettlement.get(row.settlementId) ?? [];
      list.push(row);
      balancesBySettlement.set(row.settlementId, list);
    }

    const transfersBySettlement = new Map<number, SavedTransfer[]>();
    for (const { transfer: row } of transferRows) {
      const list = transfersBySettlement.get(row.settlementId) ?? [];
      list.push(readTransfer(row));
      transfersBySettlement.set(row.settlementId, list);
    }

    const fromSavingsByCycle = new Map<number, BoundedYen>();
    for (const row of fromSavingsRows) {
      fromSavingsByCycle.set(row.cycleId, readBounded(row.total, "expenses.amount"));
    }
    const totalFromSavings = valid(
      Yen.sum([...fromSavingsByCycle.values()]).andThen((sum) => Yen.nonNegative(sum)),
      "expenses.from_savings_total",
    );

    const completed = rows.map(({ settlement: row, startedAt }) => {
      const id = readId<"Settlement">(row.id, "settlements.id");
      const balances = readBalances(balancesBySettlement.get(row.id) ?? []);
      const flowSweep = readYen(
        nonNull(row.flowSweep, "settlements.flow_sweep"),
        "settlements.flow_sweep",
      );
      const debitRefill = readYen(
        nonNull(row.debitRefill, "settlements.debit_refill"),
        "settlements.debit_refill",
      );
      const totalSweep = readYen(
        nonNull(row.totalSweep, "settlements.total_sweep"),
        "settlements.total_sweep",
      );
      const netBalance = readYen(
        nonNull(row.netBalance, "settlements.net_balance"),
        "settlements.net_balance",
      );
      const unrecordedAmount = readYen(
        nonNull(row.unrecordedAmount, "settlements.unrecorded_amount"),
        "settlements.unrecorded_amount",
      );
      const fromSavingsTotal = fromSavingsByCycle.get(row.cycleId) ?? Yen.zero;
      const extraRepayment = valid(
        Yen.nonNegative(nonNull(row.extraRepayment, "settlements.extra_repayment")),
        "settlements.extra_repayment",
      );
      const savings = valid(
        Yen.nonNegative(nonNull(row.savings, "settlements.savings")),
        "settlements.savings",
      );
      const allocation =
        totalSweep >= 0
          ? ({ kind: "surplus", extraRepayment, savings } as const)
          : ({
              kind: "deficit",
              shortfall: readPositiveAmount(-totalSweep, "settlements.total_sweep"),
            } as const);
      const { unreflectedCostTotal, mainRemaining, sweepReduction, savingsNet } = valid(
        restoreDerivedTotals({
          balances,
          netBalance,
          flowSweep,
          debitRefill,
          totalSweep,
          fromSavingsTotal,
          allocation,
        }),
        "settlements.derived_totals",
      );
      return {
        id,
        cycleId: readId<"Cycle">(row.cycleId, "settlements.cycle_id"),
        payMonth:
          row.payMonth === null
            ? null
            : valid(
                PlainMonth.from(
                  Math.floor(row.payMonth / 100),
                  valid(Month.of(row.payMonth % 100), "settlements.pay_month"),
                ),
                "settlements.pay_month",
              ),
        startedAt: readInstant(startedAt, "cycles.started_at"),
        completedAt: readInstant(
          nonNull(row.completedAt, "settlements.completed_at"),
          "settlements.completed_at",
        ),
        input: {
          salary: readInputAmount(nonNull(row.salary, "settlements.salary"), "settlements.salary"),
          extraIncome: readInputAmount(row.extraIncome, "settlements.extra_income"),
          extraIncomeMemo: readOptionalText(row.extraIncomeMemo, "settlements.extra_income_memo"),
          costLines: linesBySettlement.get(row.id) ?? [],
          balances,
          nextVariableBudget: readBounded(
            nonNull(row.nextVariableBudget, "settlements.next_variable_budget"),
            "settlements.next_variable_budget",
          ),
        },
        result: {
          netBalance,
          unreflectedCostTotal,
          chargedCostTotal: readYen(
            nonNull(row.chargedCostTotal, "settlements.charged_cost_total"),
            "settlements.charged_cost_total",
          ),
          previousOutflow: readYen(
            nonNull(row.previousOutflow, "settlements.previous_outflow"),
            "settlements.previous_outflow",
          ),
          expectedNetBalance: readYen(
            nonNull(row.expectedNetBalance, "settlements.expected_net_balance"),
            "settlements.expected_net_balance",
          ),
          unrecordedAmount,
          fromSavingsTotal,
          flowSweep,
          mainRequired: readYen(
            nonNull(row.mainRequired, "settlements.main_required"),
            "settlements.main_required",
          ),
          totalSweep,
          debitRefill,
          mainRemaining,
          sweepReduction,
          savingsNet,
          allocation,
        },
        budgetLeftover: readBudgetLeftover(boxRows, row.cycleId, unrecordedAmount),
        transfers: transfersBySettlement.get(row.id) ?? [],
      };
    });

    return {
      settlements: completed,
      fromSavingsTotal: totalFromSavings,
    };
  },
  async setTransferCheck(id, transferId, checkedAt) {
    const completed = db
      .select({ id: settlements.id })
      .from(settlements)
      .where(and(eq(settlements.id, id), eq(settlements.status, "completed")));
    const [foundSettlement, updated] = await db.batch([
      completed,
      db
        .update(settlementTransfers)
        .set({
          checkedAt:
            checkedAt === null
              ? null
              : sql`coalesce(${settlementTransfers.checkedAt}, ${writeInstant(checkedAt)})`,
        })
        .where(
          and(
            eq(settlementTransfers.id, transferId),
            eq(settlementTransfers.settlementId, id),
            sql`EXISTS (SELECT 1 FROM settlements WHERE id=${id} AND status='completed')`,
          ),
        )
        .returning(),
    ]);
    if (foundSettlement.length === 0) return "settlement";
    if (updated.length === 0) return "transfer";
    return readTransfer(onlyRow(updated, "update settlement_transfers"));
  },
});
