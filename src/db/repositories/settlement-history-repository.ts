import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Yen } from "../../domain/money/yen";
import type { SavedTransfer, SettlementRepository } from "../../usecase/ports";
import type { Database } from "../client";
import {
  readBounded,
  readId,
  readInputAmount,
  readInstant,
  readOptionalText,
  readText,
  valid,
  writeInstant,
} from "../column-codec";
import { settlementCostLines, settlements, settlementTransfers } from "../schema";
import { readCostLine } from "../settlement-draft-row";

const readTransfer = (row: typeof settlementTransfers.$inferSelect): SavedTransfer => {
  const fields = {
    id: readId<"Transfer">(row.id, "settlement_transfers.id"),
    amount: valid(Yen.positive(row.amount), "settlement_transfers.amount"),
    checkedAt:
      row.checkedAt === null ? null : readInstant(row.checkedAt, "settlement_transfers.checked_at"),
  };
  return row.kind === "extra_repayment"
    ? { ...fields, kind: row.kind, label: readText(row.label, "settlement_transfers.label") }
    : { ...fields, kind: row.kind };
};

// completed の必須列は DB の CHECK 制約で保証される。
const required = <T>(value: T | null): T => {
  if (value === null) throw new Error("確定した精算の必須列が空です");
  return value;
};
const signed = (value: number | null, column: string) => valid(Yen.of(required(value)), column);

export const settlementHistoryRepository = (
  db: Database,
): Pick<SettlementRepository, "listCompleted" | "setTransferCheck"> => {
  const completed = eq(settlements.status, "completed");
  const completedIds = db.select({ id: settlements.id }).from(settlements).where(completed);
  return {
    async listCompleted() {
      const [entries, lines, transfers] = await db.batch([
        db
          .select()
          .from(settlements)
          .where(completed)
          .orderBy(desc(settlements.completedAt), desc(settlements.id)),
        db
          .select()
          .from(settlementCostLines)
          .where(inArray(settlementCostLines.settlementId, completedIds))
          .orderBy(settlementCostLines.settlementId, settlementCostLines.sortOrder),
        db
          .select()
          .from(settlementTransfers)
          .where(inArray(settlementTransfers.settlementId, completedIds))
          .orderBy(settlementTransfers.settlementId, settlementTransfers.sortOrder),
      ]);
      const byLine = Map.groupBy(lines, (row) => row.settlementId);
      const byTransfer = Map.groupBy(transfers, (row) => row.settlementId);
      return entries.map((row) => {
        const totalSweep = signed(row.totalSweep, "total_sweep");
        const sign = Yen.classify(totalSweep);
        return {
          id: readId<"Settlement">(row.id, "settlements.id"),
          cycleId: readId<"Cycle">(row.cycleId, "settlements.cycle_id"),
          completedAt: readInstant(required(row.completedAt), "completed_at"),
          input: {
            salary: readInputAmount(required(row.salary), "salary"),
            extraIncome: readInputAmount(row.extraIncome, "extra_income"),
            extraIncomeMemo: readOptionalText(row.extraIncomeMemo, "extra_income_memo"),
            costLines: (byLine.get(row.id) ?? []).map(readCostLine),
            debitActualBalance: readInputAmount(
              required(row.debitActualBalance),
              "debit_actual_balance",
            ),
            external: {
              recordedTotal: readBounded(
                required(row.externalRecordedTotal),
                "external_recorded_total",
              ),
              actual: readBounded(required(row.externalActual), "external_actual"),
            },
            nextVariableBudget: readInputAmount(
              required(row.nextVariableBudget),
              "next_variable_budget",
            ),
          },
          result: {
            debitSpent: signed(row.debitSpent, "debit_spent"),
            unrecordedAmount: signed(row.unrecordedAmount, "unrecorded_amount"),
            mainSurplus: signed(row.mainSurplus, "main_surplus"),
            variableSurplus: signed(row.variableSurplus, "variable_surplus"),
            totalSweep,
            debitRefill: signed(row.debitRefill, "debit_refill"),
            allocation:
              sign.kind === "negative"
                ? { kind: "deficit", shortfall: sign.magnitude }
                : {
                    kind: "surplus",
                    extraRepayment: valid(
                      Yen.nonNegative(required(row.extraRepayment)),
                      "extra_repayment",
                    ),
                    savings: valid(Yen.nonNegative(required(row.savings)), "savings"),
                  },
          },
          transfers: (byTransfer.get(row.id) ?? []).map(readTransfer),
        };
      });
    },
    async setTransferCheck(id, transferId, at) {
      const parent = db
        .select({ id: settlements.id })
        .from(settlements)
        .where(and(completed, eq(settlements.id, id)));
      const [parents, updated] = await db.batch([
        parent,
        db
          .update(settlementTransfers)
          .set({
            checkedAt:
              at === null
                ? null
                : sql`coalesce(${settlementTransfers.checkedAt}, ${writeInstant(at)})`,
          })
          .where(
            and(
              inArray(settlementTransfers.settlementId, parent),
              eq(settlementTransfers.id, transferId),
            ),
          )
          .returning(),
      ]);
      if (!parents.length) return "settlement";
      return updated[0] ? readTransfer(updated[0]) : "transfer";
    },
  };
};
