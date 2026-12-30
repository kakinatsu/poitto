import { DayOfMonth } from "../domain/calendar/payday";
import type { BoundedYen } from "../domain/money/yen";
import type { CostLine, RecurringCostRef } from "../domain/recurring-cost/cost-line";
import { Balances, type CardBalance } from "../domain/settlement/balances";
import type { WizardStep } from "../domain/settlement/settlement-draft";
import type { SavedTransfer, StoredDraft } from "../usecase/ports";
import {
  nonNull,
  readFlag,
  readId,
  readInputAmount,
  readInstant,
  readOptionalText,
  readPositiveAmount,
  readPositiveInputAmount,
  readReserveSchedule,
  readText,
  valid,
} from "./column-codec";
import type {
  settlementBalances,
  settlementCostLines,
  settlements,
  settlementTransfers,
  settlementUnreflectedCosts,
} from "./schema";

type DraftRow = typeof settlements.$inferSelect;
type LineRow = typeof settlementCostLines.$inferSelect;
type BalanceRow = typeof settlementBalances.$inferSelect;
type UnreflectedRow = typeof settlementUnreflectedCosts.$inferSelect;
type TransferRow = typeof settlementTransfers.$inferSelect;

export const readTransfer = (row: TransferRow): SavedTransfer => {
  const id = readId<"Transfer">(row.id, "settlement_transfers.id");
  const amount = readPositiveAmount(row.amount, "settlement_transfers.amount");
  const checkedAt =
    row.checkedAt === null ? null : readInstant(row.checkedAt, "settlement_transfers.checked_at");
  if (row.kind === "extra_repayment") {
    return {
      id,
      kind: "extra_repayment",
      label: readText(row.label, "settlement_transfers.label"),
      amount,
      checkedAt,
    };
  }
  return { id, kind: row.kind, amount, checkedAt };
};

const readStep = (step: number): WizardStep => {
  if (step === 1 || step === 2 || step === 3 || step === 4 || step === 5) {
    return step;
  }
  throw new Error("settlements.current_step が範囲外です");
};

export const readDraft = (
  row: DraftRow,
  lines: readonly CostLine[],
  balanceRows: readonly BalanceRow[],
  unreflectedRows: readonly UnreflectedRow[],
): StoredDraft => {
  const balances = readBalancesOrNull(balanceRows);
  return {
    draftStartedAt: readInstant(row.startedAt, "settlements.started_at"),
    id: readId<"Settlement">(row.id, "settlements.id"),
    cycleId: readId<"Cycle">(row.cycleId, "settlements.cycle_id"),
    currentStep: readStep(row.currentStep),
    salary: row.salary === null ? null : readInputAmount(row.salary, "settlements.salary"),
    extraIncome: readInputAmount(row.extraIncome, "settlements.extra_income"),
    extraIncomeMemo: readOptionalText(row.extraIncomeMemo, "settlements.extra_income_memo"),
    costLines: lines,
    balances:
      balances === null
        ? null
        : {
            balances,
            atChangeCount: nonNull(row.balancesChangeCount, "settlements.balances_change_count"),
            unreflectedCosts: unreflectedRows.map((unreflected) =>
              readId<"RecurringCost">(
                unreflected.recurringCostId,
                "settlement_unreflected_costs.recurring_cost_id",
              ),
            ),
          },
  };
};

export const readBalancesOrNull = (rows: readonly BalanceRow[]): Balances | null =>
  rows.length === 0 ? null : readBalances(rows);

export const readBalances = (rows: readonly BalanceRow[]): Balances => {
  const places = new Map<"main" | "debit" | "suica" | "paypay" | "cash", BoundedYen>();
  const cards: CardBalance[] = [];
  for (const row of rows) {
    const amount = readInputAmount(row.amount, "settlement_balances.amount");
    if (row.place === "card") {
      cards.push({
        cardId: readId<"Card">(row.cardId ?? Number.NaN, "settlement_balances.card_id"),
        name: readText(row.name, "settlement_balances.name"),
        unpaid: amount,
      });
    } else {
      places.set(row.place, amount);
    }
  }
  const requirePlace = (place: "main" | "debit" | "suica" | "paypay" | "cash"): BoundedYen => {
    const value = places.get(place);
    if (value === undefined) {
      throw new Error(`settlement_balances に ${place} がありません`);
    }
    return value;
  };
  return valid(
    Balances.of({
      main: requirePlace("main"),
      debit: requirePlace("debit"),
      suica: requirePlace("suica"),
      paypay: requirePlace("paypay"),
      cash: requirePlace("cash"),
      cards,
    }),
    "settlement_balances",
  );
};

export const writeBalances = (balances: Balances): string =>
  JSON.stringify([
    { place: "main", cardId: null, name: null, amount: balances.main },
    { place: "debit", cardId: null, name: null, amount: balances.debit },
    { place: "suica", cardId: null, name: null, amount: balances.suica },
    { place: "paypay", cardId: null, name: null, amount: balances.paypay },
    { place: "cash", cardId: null, name: null, amount: balances.cash },
    ...balances.cards.map((card) => ({
      place: "card",
      cardId: card.cardId,
      name: card.name,
      amount: card.unpaid,
    })),
  ]);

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
  if (typeof source !== "string" && source.kind === "variable") {
    return { state: "unconfirmed", source: { ...source, kind: "variable" }, name };
  }
  throw new Error("未確定にできない定期支出の行です");
};

const readCostRef = (row: LineRow): RecurringCostRef => {
  if (row.ruleKind === null || row.costGroup === null || row.chargeDay === null) {
    throw new Error("定期支出の発生パターン・区分・引き落とし日のいずれかがありません");
  }
  const id = readId<"RecurringCost">(
    row.recurringCostId ?? Number.NaN,
    "settlement_cost_lines.recurring_cost_id",
  );
  const chargeDay = valid(DayOfMonth.of(row.chargeDay), "settlement_cost_lines.charge_day");
  if (row.ruleKind === "annual_reserve") {
    return {
      id,
      kind: "annual_reserve",
      costGroup: row.costGroup,
      chargeDay,
      chargeAmount: readPositiveInputAmount(
        row.annualAmount ?? Number.NaN,
        "settlement_cost_lines.annual_amount",
      ),
      schedule: readReserveSchedule(row, "settlement_cost_lines"),
    };
  }
  return {
    id,
    kind: row.ruleKind,
    costGroup: row.costGroup,
    chargeDay,
  };
};

/** バッチのバインド変数上限に収めるため、一括挿入へ JSON 1 つで渡す。 */
export const writeCostLines = (lines: readonly CostLine[]): string =>
  JSON.stringify(
    lines.map((line) => {
      if (line.state === "unconfirmed") {
        return {
          source: "recurring_cost",
          recurringCostId: line.source.id,
          ruleKind: line.source.kind,
          costGroup: line.source.costGroup,
          chargeDay: line.source.chargeDay,
          renewalMonth: null,
          annualAmount: null,
          intervalMonths: 12,
          renewalYear: null,
          name: line.name,
          amount: null,
          confirmed: 0,
          edited: 0,
        };
      }
      if (line.source === "adhoc") {
        return {
          source: "adhoc",
          recurringCostId: null,
          ruleKind: null,
          costGroup: null,
          chargeDay: null,
          renewalMonth: null,
          annualAmount: null,
          intervalMonths: 12,
          renewalYear: null,
          name: line.name,
          amount: line.amount,
          confirmed: 1,
          edited: Number(line.edited),
        };
      }
      const s = line.source;
      return {
        source: "recurring_cost",
        recurringCostId: s.id,
        ruleKind: s.kind,
        costGroup: s.costGroup,
        chargeDay: s.chargeDay,
        renewalMonth: s.kind === "annual_reserve" ? s.schedule.renewalMonth : null,
        annualAmount: s.kind === "annual_reserve" ? s.chargeAmount : null,
        intervalMonths: s.kind === "annual_reserve" ? s.schedule.intervalMonths : 12,
        renewalYear: s.kind === "annual_reserve" ? s.schedule.renewalYear : null,
        name: line.name,
        amount: line.amount,
        confirmed: 1,
        edited: Number(line.edited),
      };
    }),
  );
