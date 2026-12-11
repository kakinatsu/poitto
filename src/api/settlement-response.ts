import type { CostLineSource, CostLine as LineResponse } from "../contract/cost-line";
import type { SettlementDraftResponse, SettlementPreview } from "../contract/settlement-draft";
import type { CostLine } from "../domain/recurring-cost/cost-line";
import type { DraftView } from "../usecase/settlement/settlement-draft";
import { sweepRuleResponse } from "./to-response";

const costSource = (source: CostLine["source"]): CostLineSource =>
  typeof source === "string"
    ? { kind: source }
    : {
        kind: "recurring_cost",
        recurringCostId: source.id,
        ruleKind: source.kind,
        costGroup: source.costGroup,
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
    source:
      line.source === "pre_start"
        ? { kind: "pre_start" }
        : {
            kind: "recurring_cost",
            recurringCostId: line.source.id,
            ruleKind: line.source.kind,
            costGroup: line.source.costGroup,
          },
  };
};

const previewResponse = (preview: DraftView["preview"]): SettlementPreview =>
  preview.isOk()
    ? { kind: "ready", result: { ...preview.value, transfers: [...preview.value.transfers] } }
    : {
        kind: "not_ready",
        errors: preview.error.map((reason) =>
          reason.type === "LowVariableNotAcknowledged"
            ? { ...reason, warnings: [...reason.warnings] }
            : reason,
        ),
      };

export const settlementDraftResponse = (view: DraftView): SettlementDraftResponse => {
  const { draft, totals } = view;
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
      debitOpeningBalance: view.debitOpeningBalance,
      topUpTotal: totals.topUpTotal,
      debitRecordedTotal: totals.debitRecordedTotal,
      debitTheoreticalBalance: view.debitTheoreticalBalance,
      actualBalance:
        draft.debitBalance === null
          ? null
          : { value: draft.debitBalance.balance, stale: view.debitBalanceStale },
    },
    step4: {
      recordedTotal: totals.externalRecordedTotal,
      byCategory: [...view.externalByCategory],
      confirmed:
        draft.external === null
          ? null
          : {
              recordedTotal: draft.external.recordedTotal,
              actual: draft.external.actual,
              stale: view.externalStale,
            },
    },
    nextVariableBudget: view.next.variableBudget,
    sweepRule: sweepRuleResponse(view.next.rule),
    preview: previewResponse(view.preview),
  };
};

export const confirmedCostLines = (lines: readonly CostLine[]) =>
  lines
    .map(costLine)
    .flatMap((line) =>
      line.state === "confirmed"
        ? [{ source: line.source, name: line.name, amount: line.amount }]
        : [],
    );
