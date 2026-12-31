import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { RecurringCostId } from "../../domain/ids";
import type { NonNegativeYen } from "../../domain/money/yen";
import type { CheckedOutflowRecord, SettlementRepository } from "../../usecase/ports";
import { type Database, failedWith, onlyRow } from "../client";
import {
  nonNull,
  readBounded,
  readId,
  readInputAmount,
  readInstant,
  readPositiveAmount,
  readText,
  writeInstant,
} from "../column-codec";
import {
  budgetBoxes,
  cards,
  cycleBudgetBoxes,
  cycles,
  expenses,
  recurringCosts,
  settings,
  settlementBalances,
  settlementCostLines,
  settlements,
  settlementTransfers,
  settlementUnreflectedCosts,
} from "../schema";
import { readSettings } from "../settings-row";
import { readCostLine, readDraft, writeBalances, writeCostLines } from "../settlement-draft-row";
import { readBudgetBox } from "./budget-box-repository";
import { readCard } from "./card-repository";
import { readRecurringCostEntry } from "./recurring-cost-repository";
import { settlementCompletionRepository } from "./settlement-completion-repository";
import { settlementHistoryRepository } from "./settlement-history-repository";
import { readOpenCycle } from "./setup-repository";

export const settlementRepository = (db: Database): SettlementRepository => {
  const prevSettlementSubquery = sql`(SELECT id FROM settlements WHERE status='completed' ORDER BY completed_at DESC, id DESC LIMIT 1)`;

  return {
    async loadDraftContext() {
      const [
        settingsRows,
        cycleRows,
        cycleBoxRows,
        boxRows,
        costRows,
        cardRows,
        draftRows,
        lineRows,
        balanceRows,
        unreflectedRows,
        totalRows,
        prevSettlementRows,
        prevCostRows,
        prevOutflowRows,
        reserveRows,
      ] = await db.batch([
        db.select().from(settings).limit(1),
        db.select().from(cycles).where(isNull(cycles.closedAt)).limit(1),
        db
          .select({ box: cycleBudgetBoxes })
          .from(cycleBudgetBoxes)
          .innerJoin(cycles, eq(cycles.id, cycleBudgetBoxes.cycleId))
          .innerJoin(budgetBoxes, eq(budgetBoxes.id, cycleBudgetBoxes.budgetBoxId))
          .where(isNull(cycles.closedAt))
          .orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id)),
        db.select().from(budgetBoxes).orderBy(asc(budgetBoxes.sortOrder), asc(budgetBoxes.id)),
        db
          .select()
          .from(recurringCosts)
          .orderBy(asc(recurringCosts.sortOrder), asc(recurringCosts.id)),
        db.select().from(cards).orderBy(asc(cards.sortOrder), asc(cards.id)),
        db
          .select({ draft: settlements })
          .from(settlements)
          .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
          .where(and(eq(settlements.status, "draft"), isNull(cycles.closedAt)))
          .limit(1),
        db
          .select({ line: settlementCostLines })
          .from(settlementCostLines)
          .innerJoin(settlements, eq(settlements.id, settlementCostLines.settlementId))
          .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
          .where(and(eq(settlements.status, "draft"), isNull(cycles.closedAt)))
          .orderBy(asc(settlementCostLines.sortOrder), asc(settlementCostLines.id)),
        db
          .select({ balance: settlementBalances })
          .from(settlementBalances)
          .innerJoin(settlements, eq(settlements.id, settlementBalances.settlementId))
          .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
          .where(and(eq(settlements.status, "draft"), isNull(cycles.closedAt)))
          .orderBy(asc(settlementBalances.id)),
        db
          .select({ unreflected: settlementUnreflectedCosts })
          .from(settlementUnreflectedCosts)
          .innerJoin(settlements, eq(settlements.id, settlementUnreflectedCosts.settlementId))
          .innerJoin(cycles, eq(cycles.id, settlements.cycleId))
          .where(and(eq(settlements.status, "draft"), isNull(cycles.closedAt)))
          .orderBy(asc(settlementUnreflectedCosts.recurringCostId)),
        db
          .select({
            total: sql<number>`coalesce(sum(${expenses.amount}), 0)`,
            fromSavings: sql<number>`coalesce(sum(CASE WHEN ${expenses.fromSavings} = 1 THEN ${expenses.amount} ELSE 0 END), 0)`,
          })
          .from(expenses)
          .innerJoin(cycles, eq(cycles.id, expenses.cycleId))
          .where(isNull(cycles.closedAt)),
        db
          .select({ id: settlements.id })
          .from(settlements)
          .where(eq(settlements.status, "completed"))
          .orderBy(desc(settlements.completedAt), desc(settlements.id))
          .limit(1),
        db
          .select({
            recurringCostId: settlementCostLines.recurringCostId,
            ruleKind: settlementCostLines.ruleKind,
            amount: settlementCostLines.amount,
          })
          .from(settlementCostLines)
          .where(
            and(
              eq(settlementCostLines.settlementId, prevSettlementSubquery),
              inArray(settlementCostLines.ruleKind, ["variable", "occasional"]),
            ),
          ),
        db
          .select()
          .from(settlementTransfers)
          .where(
            and(
              eq(settlementTransfers.settlementId, prevSettlementSubquery),
              isNotNull(settlementTransfers.checkedAt),
              inArray(settlementTransfers.kind, [
                "savings",
                "extra_repayment",
                "savings_withdrawal",
              ]),
            ),
          )
          .orderBy(asc(settlementTransfers.sortOrder), asc(settlementTransfers.id)),
        db
          .select({
            recurringCostId: settlementCostLines.recurringCostId,
            completedAt: settlements.completedAt,
            amount: settlementCostLines.amount,
          })
          .from(settlementCostLines)
          .innerJoin(settlements, eq(settlements.id, settlementCostLines.settlementId))
          .where(
            and(
              eq(settlements.status, "completed"),
              eq(settlementCostLines.ruleKind, "annual_reserve"),
            ),
          )
          .orderBy(asc(settlements.completedAt), asc(settlements.id)),
      ]);
      const settingsRow = settingsRows[0];
      const cycleRow = cycleRows[0];
      if (!settingsRow || !cycleRow) return null;
      const draftRow = draftRows[0]?.draft;
      const previousActuals = new Map<RecurringCostId, NonNegativeYen>();
      for (const row of prevCostRows) {
        previousActuals.set(
          readId<"RecurringCost">(
            nonNull(row.recurringCostId, "settlement_cost_lines.recurring_cost_id"),
            "settlement_cost_lines.recurring_cost_id",
          ),
          readInputAmount(
            nonNull(row.amount, "settlement_cost_lines.amount"),
            "settlement_cost_lines.amount",
          ),
        );
      }
      const checkedOutflows: CheckedOutflowRecord[] = prevOutflowRows.map((row) => {
        const id = readId<"Transfer">(row.id, "settlement_transfers.id");
        const checkedAt = readInstant(
          nonNull(row.checkedAt, "settlement_transfers.checked_at"),
          "settlement_transfers.checked_at",
        );
        const amount = readPositiveAmount(row.amount, "settlement_transfers.amount");
        if (row.kind === "extra_repayment") {
          return {
            id,
            checkedAt,
            checked: true,
            transfer: {
              kind: "extra_repayment",
              label: readText(row.label, "settlement_transfers.label"),
              amount,
            },
          };
        }
        return {
          id,
          checkedAt,
          checked: true,
          transfer: { kind: row.kind, amount },
        };
      });
      const reserveHistory = new Map<
        RecurringCostId,
        { readonly settledOn: PlainDate; readonly amount: NonNegativeYen }[]
      >();
      for (const row of reserveRows) {
        const id = readId<"RecurringCost">(
          nonNull(row.recurringCostId, "settlement_cost_lines.recurring_cost_id"),
          "settlement_cost_lines.recurring_cost_id",
        );
        const settledOn = PlainDate.fromInstant(
          readInstant(
            nonNull(row.completedAt, "settlements.completed_at"),
            "settlements.completed_at",
          ),
        );
        const amount = readInputAmount(
          nonNull(row.amount, "settlement_cost_lines.amount"),
          "settlement_cost_lines.amount",
        );
        const list = reserveHistory.get(id) ?? [];
        list.push({ settledOn, amount });
        reserveHistory.set(id, list);
      }
      const prevRow = prevSettlementRows[0];
      const totalsRow = onlyRow(totalRows, "expenseTotal");
      return {
        settings: readSettings(settingsRow),
        budgetBoxRevision: settingsRow.budgetBoxRevision,
        recurringCostRevision: settingsRow.recurringCostRevision,
        cardRevision: settingsRow.cardRevision,
        cycle: readOpenCycle(
          cycleRow,
          cycleBoxRows.map((entry) => entry.box),
        ),
        budgetBoxes: boxRows.map(readBudgetBox),
        recurringCosts: costRows.map(readRecurringCostEntry),
        cards: cardRows.map(readCard),
        draft: draftRow
          ? readDraft(
              draftRow,
              lineRows.map((entry) => readCostLine(entry.line)),
              balanceRows.map((entry) => entry.balance),
              unreflectedRows.map((entry) => entry.unreflected),
            )
          : null,
        expenseTotal: readBounded(totalsRow.total, "expenses.amount"),
        fromSavingsTotal: readBounded(totalsRow.fromSavings, "expenses.amount"),
        previousSettlementId: prevRow ? readId<"Settlement">(prevRow.id, "settlements.id") : null,
        previousActuals,
        checkedOutflows,
        reserveHistory,
      };
    },
    async startDraft(cycleId, lines, now) {
      try {
        await db.batch([
          db
            .insert(settlements)
            .values({ cycleId, status: "draft", currentStep: 1, startedAt: writeInstant(now) }),
          db.insert(settlementCostLines).select(
            sql`SELECT NULL, s.id, j.value ->> '$.source', j.value ->> '$.recurringCostId', j.value ->> '$.ruleKind',
              j.value ->> '$.costGroup', j.value ->> '$.name', j.value ->> '$.chargeDay', j.value ->> '$.renewalMonth',
              j.value ->> '$.annualAmount', j.value ->> '$.amount',
              j.value ->> '$.confirmed', j.value ->> '$.edited', j.key,
              j.value ->> '$.intervalMonths', j.value ->> '$.renewalYear'
            FROM settlements s CROSS JOIN json_each(${writeCostLines(lines)}) j
            WHERE s.cycle_id = ${cycleId}`,
          ),
        ]);
      } catch (error) {
        if (failedWith(error, "UNIQUE constraint failed: settlements.cycle_id")) {
          return;
        }
        throw error;
      }
    },
    async saveDraft(id, cycleId, write) {
      const open = sql`EXISTS (SELECT 1 FROM cycles WHERE id=${cycleId} AND closed_at IS NULL)`;
      const active = and(
        eq(settlements.id, id),
        eq(settlements.cycleId, cycleId),
        eq(settlements.status, "draft"),
        open,
      );
      const target = sql`(SELECT id FROM settlements WHERE id=${id} AND cycle_id=${cycleId} AND status='draft' AND ${open})`;
      switch (write.step) {
        case 1: {
          const rows = await db
            .update(settlements)
            .set({
              salary: write.salary,
              extraIncome: write.extraIncome,
              extraIncomeMemo: write.extraIncomeMemo,
              currentStep: sql`max(${settlements.currentStep}, 2)`,
            })
            .where(active)
            .returning({ id: settlements.id });
          return rows.length === 1;
        }
        case 2: {
          const [, , rows] = await db.batch([
            db
              .delete(settlementCostLines)
              .where(sql`${settlementCostLines.settlementId} = ${target}`),
            db.insert(settlementCostLines).select(
              sql`SELECT NULL, s.id, j.value ->> '$.source', j.value ->> '$.recurringCostId', j.value ->> '$.ruleKind',
                j.value ->> '$.costGroup', j.value ->> '$.name', j.value ->> '$.chargeDay', j.value ->> '$.renewalMonth',
                j.value ->> '$.annualAmount', j.value ->> '$.amount',
                j.value ->> '$.confirmed', j.value ->> '$.edited', j.key,
                j.value ->> '$.intervalMonths', j.value ->> '$.renewalYear'
              FROM settlements s CROSS JOIN json_each(${writeCostLines(write.lines)}) j
              WHERE s.id = ${target}`,
            ),
            db
              .update(settlements)
              .set({ currentStep: sql`max(${settlements.currentStep}, 3)` })
              .where(active)
              .returning({ id: settlements.id }),
          ]);
          return rows.length === 1;
        }
        case 3: {
          const [, , , , rows] = await db.batch([
            db
              .delete(settlementBalances)
              .where(sql`${settlementBalances.settlementId} = ${target}`),
            db.insert(settlementBalances).select(
              sql`SELECT NULL, s.id, j.value ->> '$.place', j.value ->> '$.cardId', j.value ->> '$.name', j.value ->> '$.amount'
              FROM settlements s CROSS JOIN json_each(${writeBalances(write.balances)}) j
              WHERE s.id = ${target}`,
            ),
            db
              .delete(settlementUnreflectedCosts)
              .where(sql`${settlementUnreflectedCosts.settlementId} = ${target}`),
            db.insert(settlementUnreflectedCosts).select(
              sql`SELECT s.id, j.value
              FROM settlements s CROSS JOIN json_each(${JSON.stringify(write.unreflectedCosts)}) j
              WHERE s.id = ${target}`,
            ),
            db
              .update(settlements)
              .set({
                balancesChangeCount: sql`(SELECT expense_change_count FROM cycles WHERE id=${cycleId})`,
                currentStep: sql`max(${settlements.currentStep}, 4)`,
              })
              .where(active)
              .returning({ id: settlements.id }),
          ]);
          return rows.length === 1;
        }
      }
    },
    ...settlementCompletionRepository(db),
    ...settlementHistoryRepository(db),
  };
};
