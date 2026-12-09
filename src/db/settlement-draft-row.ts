import type { CostLine } from "../domain/recurring-cost/cost-line";
import type { WizardStep } from "../domain/settlement/settlement-draft";
import type { StoredDraft } from "../usecase/ports";
import {
  readBounded,
  readFlag,
  readId,
  readInputAmount,
  readOptionalText,
  readText,
} from "./column-codec";
import type { settlementCostLines, settlements } from "./schema";

type DraftRow = typeof settlements.$inferSelect;
type LineRow = typeof settlementCostLines.$inferSelect;

const readStep = (step: number): WizardStep => {
  if (step === 1 || step === 2 || step === 3 || step === 4 || step === 5 || step === 6) {
    return step;
  }
  throw new Error("settlements.current_step が範囲外です");
};

export const readDraft = (row: DraftRow, lines: readonly CostLine[]): StoredDraft => ({
  id: readId<"Settlement">(row.id, "settlements.id"),
  cycleId: readId<"Cycle">(row.cycleId, "settlements.cycle_id"),
  currentStep: readStep(row.currentStep),
  salary: row.salary === null ? null : readInputAmount(row.salary, "settlements.salary"),
  extraIncome: readInputAmount(row.extraIncome, "settlements.extra_income"),
  extraIncomeMemo: readOptionalText(row.extraIncomeMemo, "settlements.extra_income_memo"),
  costLines: lines,
  debitBalance:
    row.debitActualBalance !== null && row.debitBalanceChangeCount !== null
      ? {
          balance: readInputAmount(row.debitActualBalance, "settlements.debit_actual_balance"),
          atChangeCount: row.debitBalanceChangeCount,
        }
      : null,
  external:
    row.externalRecordedTotal !== null && row.externalActual !== null
      ? {
          recordedTotal: readBounded(
            row.externalRecordedTotal,
            "settlements.external_recorded_total",
          ),
          actual: readBounded(row.externalActual, "settlements.external_actual"),
        }
      : null,
});

export const readCostLine = (row: LineRow): CostLine => {
  const name = readText(row.name, "settlement_cost_lines.name");
  const source = row.source === "recurring_cost" ? readCostRef(row) : row.source;
  if (readFlag(row.confirmed, "settlement_cost_lines.confirmed")) {
    return {
      state: "confirmed",
      source,
      name,
      amount: readInputAmount(row.amount ?? Number.NaN, "settlement_cost_lines.amount"),
      edited: readFlag(row.edited, "settlement_cost_lines.edited"),
    };
  }
  if (source === "pre_start") {
    return { state: "unconfirmed", source, name };
  }
  if (typeof source !== "string" && source.kind === "variable") {
    return {
      state: "unconfirmed",
      source: { id: source.id, kind: source.kind, costGroup: source.costGroup },
      name,
    };
  }
  throw new Error("未確定にできない定期支出の行です");
};

const readCostRef = (row: LineRow) => {
  if (row.ruleKind === null || row.costGroup === null) {
    throw new Error("定期支出の発生パターンまたは区分がありません");
  }
  return {
    id: readId<"RecurringCost">(
      row.recurringCostId ?? Number.NaN,
      "settlement_cost_lines.recurring_cost_id",
    ),
    kind: row.ruleKind,
    costGroup: row.costGroup,
  };
};

/** バッチのバインド変数上限に収めるため、一括挿入へ JSON 1 つで渡す。 */
export const writeCostLines = (lines: readonly CostLine[]): string =>
  JSON.stringify(
    lines.map((line) => ({
      source: typeof line.source === "string" ? line.source : "recurring_cost",
      recurringCostId: typeof line.source === "string" ? null : line.source.id,
      ruleKind: typeof line.source === "string" ? null : line.source.kind,
      costGroup: typeof line.source === "string" ? null : line.source.costGroup,
      name: line.name,
      amount: line.state === "confirmed" ? line.amount : null,
      confirmed: Number(line.state === "confirmed"),
      edited: Number(line.state === "confirmed" && line.edited),
    })),
  );
