import { Result } from "better-result";
import { debitTheoreticalBalance } from "../../domain/budget/dashboard";
import { payMonth, samePayPeriod } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  initialCostLines,
  occasionalHints,
  refreshCostLines,
  renewalReminders,
} from "../../domain/recurring-cost/cost-line";
import { computeSettlement } from "../../domain/settlement/compute-settlement";
import { ReadySettlement } from "../../domain/settlement/ready-settlement";
import type { Clock, DraftContext, SettlementRepository, StoredDraft } from "../ports";
import type { NotSetUp } from "../setup/require-setup";
import { type DraftStepError, type DraftStepInput, prepareStep } from "./settlement-step";

export type SettlementDeps = { readonly settlements: SettlementRepository; readonly clock: Clock };
export type DraftNotFound = { readonly type: "DraftNotFound" };
export type DraftError = NotSetUp | DraftNotFound | DraftStepError;

const draftNotFound = { type: "DraftNotFound" } as const;

const viewOf = (context: DraftContext, stored: StoredDraft, today: PlainDate) => {
  const { cycle, settings, totals, activeCosts } = context;
  const draft = { ...stored, costLines: refreshCostLines(stored.costLines, activeCosts) };
  const previous = context.previous ?? new Map();
  const month = payMonth(today, settings.payday);
  const next = { variableBudget: settings.variableBudget, rule: settings.sweepRule };
  const checked = ReadySettlement.validateForCompletion(
    draft,
    cycle,
    totals,
    next,
    previous,
    { today, payday: settings.payday },
    { lowVariable: true, samePayPeriod: true },
  );
  const variableIds = new Set(
    draft.costLines.flatMap(({ source }) =>
      typeof source !== "string" && source.kind === "variable" ? [source.id] : [],
    ),
  );
  return {
    draft,
    isFirstSettlement: context.previous === null,
    samePayPeriod: samePayPeriod(PlainDate.fromInstant(cycle.startedAt), today, settings.payday),
    defaultSalary: settings.defaultSalary,
    previousActuals: [...previous].flatMap(([recurringCostId, amount]) =>
      variableIds.has(recurringCostId) ? [{ recurringCostId, amount }] : [],
    ),
    occasionalHints: occasionalHints(activeCosts, previous),
    renewalReminders: month.isOk() ? renewalReminders(activeCosts, month.value) : [],
    debitOpeningBalance: cycle.debitOpeningBalance,
    totals,
    debitTheoreticalBalance: debitTheoreticalBalance(
      cycle.debitOpeningBalance,
      totals.topUpTotal,
      totals.debitRecordedTotal,
    ),
    debitBalanceStale:
      draft.debitBalance !== null && draft.debitBalance.atChangeCount !== cycle.debitChangeCount,
    externalByCategory: context.externalByCategory,
    externalStale:
      draft.external !== null && draft.external.recordedTotal !== totals.externalRecordedTotal,
    next,
    preview: checked.map(computeSettlement),
  };
};

export type DraftView = ReturnType<typeof viewOf>;

export const load = async (deps: SettlementDeps): Promise<Result<DraftContext, NotSetUp>> => {
  const context = await deps.settlements.loadDraftContext();
  return context === null ? Result.err({ type: "NotSetUp" }) : Result.ok(context);
};

const currentView = (context: DraftContext, today: PlainDate): Result<DraftView, DraftNotFound> =>
  context.draft === null
    ? Result.err(draftNotFound)
    : Result.ok(viewOf(context, context.draft, today));

export const getSettlementDraft = async (deps: SettlementDeps) => {
  const context = await load(deps);
  const today = PlainDate.fromInstant(deps.clock.now());
  return context.andThen((loaded) => currentView(loaded, today));
};

export const startSettlement = (deps: SettlementDeps): Promise<Result<DraftView, DraftError>> =>
  Result.gen(async function* () {
    const context = yield* Result.await(load(deps));
    const now = deps.clock.now();
    const today = PlainDate.fromInstant(now);
    if (context.draft !== null) {
      return currentView(context, today);
    }
    const lines = initialCostLines(context.activeCosts, context.previous === null);
    await deps.settlements.startDraft(context.cycle.id, lines, now);
    const refreshed = yield* Result.await(load(deps));
    return currentView(refreshed, today);
  });

export const updateSettlementStep = (
  deps: SettlementDeps,
  input: DraftStepInput,
): Promise<Result<DraftView, DraftError>> =>
  Result.gen(async function* () {
    const context = yield* Result.await(load(deps));
    if (context.draft === null) {
      return Result.err(draftNotFound);
    }
    const write = yield* prepareStep(context, context.draft, input);
    const saved = await deps.settlements.saveDraft(context.draft.id, context.cycle.id, write);
    if (!saved && input.step !== 4) {
      return Result.err(draftNotFound);
    }
    const refreshed = yield* Result.await(load(deps));
    if (refreshed.draft?.id !== context.draft.id || refreshed.cycle.id !== context.cycle.id) {
      return Result.err(draftNotFound);
    }
    if (!saved) {
      return Result.err({
        type: "ExternalTotalChanged",
        latest: refreshed.totals.externalRecordedTotal,
      } as const);
    }
    return currentView(refreshed, PlainDate.fromInstant(deps.clock.now()));
  });
