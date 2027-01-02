import type { Balances as BalancesResponse } from "../contract/balances";
import type {
  ConfirmedCostLine as ConfirmedCostLineResponse,
  CostLineSource,
  CostLine as LineResponse,
} from "../contract/cost-line";
import type {
  CompletedSettlement,
  CompletedSettlement as SettlementResultResponse,
} from "../contract/settlement";
import type { SettlementDraftResponse, SettlementPreview } from "../contract/settlement-draft";
import { PlainDate } from "../domain/calendar/plain-date";
import type { ConfirmedCostLine, CostLine } from "../domain/recurring-cost/cost-line";
import type { Balances } from "../domain/settlement/balances";
import type { SettlementResult } from "../domain/settlement/compute-settlement";
import type { SavedTransfer } from "../usecase/ports";
import type { CompletedSettlementView } from "../usecase/settlement/settlement-completion";
import type { DraftView } from "../usecase/settlement/settlement-draft";
import { sweepRuleResponse } from "./to-response";

const costSource = (source: CostLine["source"]): CostLineSource =>
  source === "adhoc"
    ? { kind: "adhoc" }
    : {
        kind: "recurring_cost",
        recurringCostId: source.id,
        ruleKind: source.kind,
        costGroup: source.costGroup,
        chargeDay: source.chargeDay,
      };

export const costLine = (line: CostLine): LineResponse => {
  if (line.state === "confirmed") {
    return {
      state: "confirmed",
      name: line.name,
      source: costSource(line.source),
      amount: line.amount,
      edited: line.edited,
    };
  }
  return {
    state: "unconfirmed",
    name: line.name,
    source: {
      kind: "recurring_cost",
      recurringCostId: line.source.id,
      ruleKind: line.source.kind,
      costGroup: line.source.costGroup,
      chargeDay: line.source.chargeDay,
    },
  };
};

export const confirmedCostLines = (
  lines: readonly ConfirmedCostLine[],
): ConfirmedCostLineResponse[] =>
  lines.map((line) => ({
    source: costSource(line.source),
    name: line.name,
    amount: line.amount,
  }));

export const balancesResponse = (balances: Balances): BalancesResponse => ({
  main: balances.main,
  debit: balances.debit,
  suica: balances.suica,
  paypay: balances.paypay,
  cash: balances.cash,
  cards: balances.cards.map((card) => ({
    cardId: card.cardId,
    name: card.name,
    unpaid: card.unpaid,
  })),
});

export const resultValuesResponse = (
  result: Omit<SettlementResult, "transfers">,
): SettlementResultResponse["result"] => ({
  netBalance: result.netBalance,
  unreflectedCostTotal: result.unreflectedCostTotal,
  chargedCostTotal: result.chargedCostTotal,
  previousOutflow: result.previousOutflow,
  expectedNetBalance: result.expectedNetBalance,
  unrecordedAmount: result.unrecordedAmount,
  fromSavingsTotal: result.fromSavingsTotal,
  flowSweep: result.flowSweep,
  mainRequired: result.mainRequired,
  totalSweep: result.totalSweep,
  debitRefill: result.debitRefill,
  mainRemaining: result.mainRemaining,
  sweepReduction: result.sweepReduction,
  savingsNet: result.savingsNet,
  allocation: result.allocation,
});

const previewResponse = (preview: DraftView["preview"]): SettlementPreview =>
  preview.isOk()
    ? {
        kind: "ready",
        result: {
          ...resultValuesResponse(preview.value.result),
          transfers: [...preview.value.result.transfers],
        },
        needsUnrecordedConfirmation: preview.value.needsUnrecordedConfirmation,
        chargesToday: [...preview.value.chargesToday],
      }
    : {
        kind: "not_ready",
        errors: preview.error.map((reason) =>
          reason.type === "LowVariableNotAcknowledged"
            ? { ...reason, warnings: [...reason.warnings] }
            : reason,
        ),
      };

export const settlementDraftResponse = (view: DraftView): SettlementDraftResponse => {
  const { draft } = view;
  return {
    cycleId: draft.cycleId,
    currentStep: draft.currentStep,
    isFirstSettlement: view.isFirstSettlement,
    samePayPeriod: view.samePayPeriod,
    step1: {
      salary: draft.salary,
      defaultSalary: view.defaultSalary,
      extraIncome: draft.extraIncome,
      extraIncomeMemo: draft.extraIncomeMemo,
    },
    step2: {
      lines: draft.costLines.map(costLine),
      previousActuals: [...view.previousActuals],
      occasionalHints: [...view.occasionalHints],
      renewalReminders: [...view.renewalReminders],
    },
    step3: {
      balances: draft.balances === null ? null : balancesResponse(draft.balances.balances),
      stale: view.stale,
      cardsChanged: view.cardsChanged,
      activeCards: [...view.activeCards],
      recentCharges: view.recentCharges.map((charge) => ({
        ...charge,
        chargedOn: PlainDate.toIsoString(charge.chargedOn),
      })),
    },
    nextVariableBudget: view.nextVariableBudget,
    sweepRule: sweepRuleResponse(view.nextSweepRule),
    preview: previewResponse(view.preview),
  };
};

export const transferResponse = (transfer: SavedTransfer) => ({
  ...transfer,
  checkedAt: transfer.checkedAt === null ? null : new Date(transfer.checkedAt).toISOString(),
});

export const completedSettlementResponse = (
  entry: CompletedSettlementView,
): CompletedSettlement => ({
  id: entry.id,
  cycleId: entry.cycleId,
  startedAt: new Date(entry.startedAt).toISOString(),
  completedAt: new Date(entry.completedAt).toISOString(),
  payMonth: entry.payMonth,
  input: {
    salary: entry.input.salary,
    extraIncome: entry.input.extraIncome,
    extraIncomeMemo: entry.input.extraIncomeMemo,
    costLines: confirmedCostLines(entry.input.costLines),
    balances: balancesResponse(entry.input.balances),
    nextVariableBudget: entry.input.nextVariableBudget,
  },
  result: resultValuesResponse(entry.result),
  budgetLeftover: {
    boxes: entry.budgetLeftover.boxes.map((box) => ({
      budgetBoxId: box.budgetBoxId,
      name: box.name,
      leftover: box.leftover,
    })),
    unrecorded: entry.budgetLeftover.unrecorded,
    total: entry.budgetLeftover.total,
  },
  transfers: entry.transfers.map(transferResponse),
});
