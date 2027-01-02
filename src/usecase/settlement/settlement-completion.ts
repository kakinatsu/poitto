import { Result } from "better-result";
import { payMonth } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import { computeSettlement } from "../../domain/settlement/compute-settlement";
import {
  type Acknowledged,
  type CompletionError,
  ReadySettlement,
} from "../../domain/settlement/ready-settlement";
import { planUndo, type UndoError } from "../../domain/settlement/undo";
import type { CalendarOutOfRange } from "../dashboard/get-dashboard";
import type { CompletedSettlementRecord } from "../ports";
import type { NotSetUp } from "../setup/require-setup";
import {
  buildDraft,
  type DraftNotFound,
  type DraftView,
  type OutflowOutOfRange,
  prepareCompletion,
  type SettlementDeps,
} from "./settlement-draft";

export type CompleteSettlementError =
  | NotSetUp
  | DraftNotFound
  | CalendarOutOfRange
  | OutflowOutOfRange
  | { readonly type: "SettlementNotReady"; readonly errors: readonly CompletionError[] }
  | { readonly type: "CompleteConflict" };

export type CompletedSettlementView = CompletedSettlementRecord;

/** 精算の確定（POST /api/settlement/draft/complete、要件 §5.3、domain-design §7.5.1） */
export const completeSettlement = (
  deps: SettlementDeps,
  acknowledged: Acknowledged,
): Promise<Result<CompletedSettlementView, CompleteSettlementError>> =>
  Result.gen(async function* () {
    const rawContext = await deps.settlements.loadDraftContext();
    const now = deps.clock.now();
    const today = PlainDate.fromInstant(now);
    const { context, draft, refreshedDraft, nextBudget, completionContextOf } =
      yield* prepareCompletion(rawContext, today);
    const { settings, cycle } = context;
    if (nextBudget.isErr()) {
      return Result.err({
        type: "SettlementNotReady",
        errors: [{ type: "VariableBudgetOutOfRange" }],
      } satisfies CompleteSettlementError);
    }
    const ready = ReadySettlement.validateForCompletion(
      refreshedDraft,
      completionContextOf(nextBudget.value.boxes),
      acknowledged,
    );
    if (ready.isErr()) {
      return Result.err({
        type: "SettlementNotReady",
        errors: ready.error,
      } satisfies CompleteSettlementError);
    }
    const computed = computeSettlement(ready.value);
    const pm = payMonth(PlainDate.fromInstant(draft.draftStartedAt), settings.payday);
    const savedMonth = pm.isOk() ? pm.value : null;
    const saved = await deps.settlements.complete({
      payMonth: savedMonth,
      context,
      draft: refreshedDraft,
      originalLines: draft.costLines,
      balances: ready.value.balances,
      unreflectedCosts: ready.value.unreflectedCosts,
      atChangeCount: cycle.expenseChangeCount,
      nextBoxes: nextBudget.value.boxes,
      nextVariableBudget: ready.value.nextVariableBudget,
      result: computed,
      now,
    });
    if (saved === null) {
      return Result.err({ type: "CompleteConflict" } satisfies CompleteSettlementError);
    }
    const { transfers: _planned, ...resultValues } = computed;
    return Result.ok({
      id: draft.id,
      cycleId: cycle.id,
      startedAt: cycle.startedAt,
      completedAt: now,
      payMonth: savedMonth,
      input: {
        salary: ready.value.salary,
        extraIncome: ready.value.extraIncome,
        extraIncomeMemo: draft.extraIncomeMemo,
        costLines: ready.value.costLines,
        balances: ready.value.balances,
        nextVariableBudget: ready.value.nextVariableBudget,
      },
      result: resultValues,
      budgetLeftover: saved.budgetLeftover,
      transfers: saved.transfers,
    });
  });

export type UndoSettlementError =
  | NotSetUp
  | DraftNotFound
  | CalendarOutOfRange
  | OutflowOutOfRange
  | UndoError
  | { readonly type: "UndoConflict" };

/** 直近の精算を取り消す（POST /api/settlements/latest/undo、要件 §5.3-5） */
export const undoLastSettlement = (
  deps: SettlementDeps,
): Promise<Result<DraftView, UndoSettlementError>> =>
  Result.gen(async function* () {
    const context = await deps.settlements.loadDraftContext();
    if (context === null) {
      return Result.err({ type: "NotSetUp" } satisfies UndoSettlementError);
    }
    const undoContext = await deps.settlements.latestUndoContext();
    if (undoContext === null) {
      return Result.err({ type: "NotLatest" } satisfies UndoSettlementError);
    }
    const plan = yield* planUndo(undoContext.target, undoContext.target.id, {
      expenseCount: undoContext.expenseCount,
    });
    const ok = await deps.settlements.undo(plan, undoContext.nextCycleId);
    if (!ok) {
      return Result.err({ type: "UndoConflict" } satisfies UndoSettlementError);
    }
    return buildDraft(
      await deps.settlements.loadDraftContext(),
      PlainDate.fromInstant(deps.clock.now()),
    );
  });
