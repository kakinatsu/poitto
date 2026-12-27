import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { CardId, RecurringCostId } from "../../domain/ids";
import { type BoundedYen, Yen } from "../../domain/money/yen";
import type { NonEmptyText } from "../../domain/non-empty-text";
import {
  type CostLine,
  costRef,
  initialCostLine,
  refreshCostLines,
} from "../../domain/recurring-cost/cost-line";
import { Balances, type CardBalance } from "../../domain/settlement/balances";
import type { CalendarOutOfRange } from "../dashboard/get-dashboard";
import type { DraftContext, DraftStepWrite, StoredDraft } from "../ports";
import type { NotSetUp } from "../setup/require-setup";
import {
  activeRecurringCosts,
  buildDraft,
  type DraftNotFound,
  type DraftView,
  type OutflowOutOfRange,
  type SettlementDeps,
} from "./settlement-draft";

export type Step1Input = {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly extraIncomeMemo: NonEmptyText | null;
};

export type Step2LineInput =
  | {
      readonly kind: "recurring_cost";
      readonly recurringCostId: RecurringCostId;
      readonly amount:
        | { readonly entry: "master" }
        | { readonly entry: "manual"; readonly value: BoundedYen };
    }
  | { readonly kind: "adhoc"; readonly name: NonEmptyText; readonly amount: BoundedYen };

export type Step3Input = {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly { readonly cardId: CardId; readonly unpaid: BoundedYen }[];
  readonly unreflectedCosts: readonly RecurringCostId[];
};

export type StepError =
  | NotSetUp
  | DraftNotFound
  | CalendarOutOfRange
  | OutflowOutOfRange
  | { readonly type: "CostLineRecurringCostDuplicated"; readonly recurringCostId: RecurringCostId }
  | { readonly type: "ActiveRecurringCostLineMissing"; readonly recurringCostId: RecurringCostId }
  | { readonly type: "RecurringCostNotFound"; readonly recurringCostId: RecurringCostId }
  | { readonly type: "AboveTotalLimit"; readonly scope: "step2" }
  | { readonly type: "CardSetChanged" }
  | { readonly type: "BalanceTotalOutOfRange" };

const resolveStep2Lines = (
  inputs: readonly Step2LineInput[],
  context: DraftContext,
  draft: StoredDraft,
): Result<readonly CostLine[], StepError> => {
  const active = activeRecurringCosts(context.recurringCosts);
  const activeById = new Map(active.map((cost) => [cost.id, cost]));
  const archivedManualById = new Map(
    draft.costLines.flatMap((line) =>
      line.source !== "adhoc" && line.state === "confirmed" && line.edited
        ? [[line.source.id, line] as const]
        : [],
    ),
  );
  const sentRecurringIds = inputs.flatMap((i) =>
    i.kind === "recurring_cost" ? [i.recurringCostId] : [],
  );
  const duplicated = sentRecurringIds.find((id, i) => sentRecurringIds.indexOf(id) !== i);
  if (duplicated !== undefined) {
    return Result.err({
      type: "CostLineRecurringCostDuplicated",
      recurringCostId: duplicated,
    });
  }
  const resolvedResult = Result.all(
    inputs.map((input): Result<CostLine, StepError> => {
      if (input.kind === "adhoc") {
        return Result.ok({
          state: "confirmed",
          source: "adhoc",
          name: input.name,
          amount: input.amount,
          edited: true,
        });
      }
      const id = input.recurringCostId;
      const master = activeById.get(id);
      if (master !== undefined) {
        return Result.ok(
          input.amount.entry === "master"
            ? initialCostLine(master)
            : {
                state: "confirmed",
                source: costRef(master),
                name: master.name,
                amount: input.amount.value,
                edited: true,
              },
        );
      }
      const archivedManual = archivedManualById.get(id);
      if (archivedManual !== undefined && input.amount.entry === "manual") {
        return Result.ok({ ...archivedManual, amount: input.amount.value });
      }
      return Result.err({ type: "RecurringCostNotFound", recurringCostId: id });
    }),
  );
  if (resolvedResult.isErr()) {
    return resolvedResult;
  }
  const sentSet = new Set(sentRecurringIds);
  const missing = active.find((cost) => !sentSet.has(cost.id));
  if (missing !== undefined) {
    return Result.err({ type: "ActiveRecurringCostLineMissing", recurringCostId: missing.id });
  }
  const confirmedAmounts = resolvedResult.value.flatMap((l) =>
    l.state === "confirmed" ? [l.amount] : [],
  );
  if (Yen.sumBounded(confirmedAmounts).isErr()) {
    return Result.err({ type: "AboveTotalLimit", scope: "step2" });
  }
  return Result.ok(resolvedResult.value);
};

const resolveStep3Balances = (
  input: Step3Input,
  context: DraftContext,
): Result<Balances, StepError> => {
  const activeCards = context.cards.filter((c) => c.archivedAt === null);
  const nameById = new Map(activeCards.map((c) => [c.id, c.name]));
  const cardsResult = Result.all(
    input.cards.map((c): Result<CardBalance, StepError> => {
      const name = nameById.get(c.cardId);
      return name === undefined
        ? Result.err({ type: "CardSetChanged" })
        : Result.ok({ cardId: c.cardId, name, unpaid: c.unpaid });
    }),
  );
  if (cardsResult.isErr() || cardsResult.value.length !== activeCards.length) {
    return cardsResult.isErr() ? cardsResult : Result.err({ type: "CardSetChanged" });
  }
  return Balances.of({
    main: input.main,
    debit: input.debit,
    suica: input.suica,
    paypay: input.paypay,
    cash: input.cash,
    cards: cardsResult.value,
  }).mapError((): StepError => ({ type: "BalanceTotalOutOfRange" }));
};

/** 選べるのは、今の定期支出の行だけ。ほかの画面でアーカイブされた項目などは拒む */
const resolveUnreflectedCosts = (
  ids: readonly RecurringCostId[],
  context: DraftContext,
  draft: StoredDraft,
): Result<readonly RecurringCostId[], StepError> => {
  const lines = refreshCostLines(draft.costLines, activeRecurringCosts(context.recurringCosts));
  const known = new Set(lines.flatMap((line) => (line.source === "adhoc" ? [] : [line.source.id])));
  const unknown = ids.find((id) => !known.has(id));
  return unknown === undefined
    ? Result.ok(ids)
    : Result.err({ type: "RecurringCostNotFound", recurringCostId: unknown });
};

const saveStep = async (
  deps: SettlementDeps,
  prepare: (context: DraftContext, draft: StoredDraft) => Result<DraftStepWrite, StepError>,
): Promise<Result<DraftView, StepError>> => {
  const now = deps.clock.now();
  const context = await deps.settlements.loadDraftContext();
  if (context === null) {
    return Result.err({ type: "NotSetUp" } satisfies NotSetUp);
  }
  if (context.draft === null) {
    return Result.err({ type: "DraftNotFound" });
  }
  const write = prepare(context, context.draft);
  if (write.isErr()) {
    return Result.err(write.error);
  }
  const saved = await deps.settlements.saveDraft(context.draft.id, context.cycle.id, write.value);
  if (!saved) {
    return Result.err({ type: "DraftNotFound" });
  }
  return buildDraft(await deps.settlements.loadDraftContext(), PlainDate.fromInstant(now));
};

export const updateStep1 = (deps: SettlementDeps, input: Step1Input) =>
  saveStep(deps, () => Result.ok({ step: 1, ...input }));

export const updateStep2 = (deps: SettlementDeps, lines: readonly Step2LineInput[]) =>
  saveStep(deps, (context, draft) =>
    resolveStep2Lines(lines, context, draft).map((resolved) => ({ step: 2, lines: resolved })),
  );

export const updateStep3 = (deps: SettlementDeps, input: Step3Input) =>
  saveStep(deps, (context, draft) =>
    Result.gen(function* () {
      const balances = yield* resolveStep3Balances(input, context);
      const unreflectedCosts = yield* resolveUnreflectedCosts(
        input.unreflectedCosts,
        context,
        draft,
      );
      return Result.ok({ step: 3 as const, balances, unreflectedCosts });
    }),
  );
