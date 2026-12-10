import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import { refreshCostLines } from "../../domain/recurring-cost/cost-line";
import { computeSettlement } from "../../domain/settlement/compute-settlement";
import { ReadySettlement } from "../../domain/settlement/ready-settlement";
import { planUndo } from "../../domain/settlement/undo";
import { getSettlementDraft, load, type SettlementDeps } from "./settlement-draft";

export const completeSettlement = (
  deps: SettlementDeps,
  acknowledged: { lowVariable: boolean; samePayPeriod: boolean },
) =>
  Result.gen(async function* () {
    const context = yield* Result.await(load(deps));
    if (context.draft === null) return Result.err({ type: "DraftNotFound" } as const);
    const draft = {
      ...context.draft,
      costLines: refreshCostLines(context.draft.costLines, context.activeCosts),
    };
    const now = deps.clock.now();
    const ready = yield* ReadySettlement.validateForCompletion(
      draft,
      context.cycle,
      context.totals,
      { variableBudget: context.settings.variableBudget, rule: context.settings.sweepRule },
      context.previous ?? new Map(),
      { today: PlainDate.fromInstant(now), payday: context.settings.payday },
      acknowledged,
    ).mapError((errors) => ({ type: "SettlementNotReady", errors }) as const);
    const result = computeSettlement(ready);
    const transferIds = await deps.settlements.complete({
      context,
      draft,
      result,
      now,
      originalLines: context.draft.costLines,
      ready,
      debitChangeCount: context.cycle.debitChangeCount,
      recordedTotal: context.totals.externalRecordedTotal,
    });
    if (transferIds === null) return Result.err({ type: "CompleteConflict" } as const);
    return Result.ok({
      draft,
      ready,
      result,
      transferIds,
      now,
      recordedTotal: context.totals.externalRecordedTotal,
    });
  });

export const undoLastSettlement = (deps: SettlementDeps) =>
  Result.gen(async function* () {
    yield* Result.await(load(deps));
    const context = await deps.settlements.latestUndoContext();
    if (context === null) return Result.err({ type: "NotLatest" } as const);
    const plan = yield* planUndo(context.target, context.target.id, context);
    if (!(await deps.settlements.undo(plan, context.nextCycleId)))
      return Result.err({ type: "UndoConflict" } as const);
    return await getSettlementDraft(deps);
  });
