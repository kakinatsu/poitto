import { Result } from "better-result";
import { buildCycleBudgetBoxes, type CycleBudgetBox } from "../../domain/budget/budget-box";
import { DateRange } from "../../domain/calendar/date-range";
import { PlainMonth } from "../../domain/calendar/month";
import { dayIn, payMonth, samePayPeriod, settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { CardId, RecurringCostId } from "../../domain/ids";
import type { BoundedYen, NonNegativeYen, SignedBoundedYen } from "../../domain/money/yen";
import type { NonEmptyText } from "../../domain/non-empty-text";
import { type RecentCharge, recentCharges } from "../../domain/recurring-cost/charged-cost";
import {
  type CostLine,
  initialCostLines,
  occasionalHints,
  refreshCostLines,
  renewalReminders,
} from "../../domain/recurring-cost/cost-line";
import type { RecurringCost, RecurringCostEntry } from "../../domain/recurring-cost/recurring-cost";
import { isChargeMonth } from "../../domain/recurring-cost/reserve-schedule";
import { sameCards } from "../../domain/settlement/balances";
import type { SettlementResult } from "../../domain/settlement/compute-settlement";
import { computeSettlement } from "../../domain/settlement/compute-settlement";
import { previousOutflow } from "../../domain/settlement/previous-outflow";
import {
  type CompletionContext,
  type CompletionError,
  ReadySettlement,
} from "../../domain/settlement/ready-settlement";
import type { SweepRule } from "../../domain/settlement/sweep-rule";
import { needsUnrecordedConfirmation } from "../../domain/settlement/unrecorded";
import type { CalendarOutOfRange } from "../dashboard/get-dashboard";
import type { Clock, DraftContext, SettlementRepository, StoredDraft } from "../ports";
import type { NotSetUp } from "../setup/require-setup";

export type SettlementDeps = { readonly settlements: SettlementRepository; readonly clock: Clock };

export type DraftNotFound = { readonly type: "DraftNotFound" };

export type OutflowOutOfRange = { readonly type: "OutflowOutOfRange" };

export type ChargeToday = {
  readonly recurringCostId: RecurringCostId;
  readonly name: NonEmptyText;
};

export type DraftPreview = {
  readonly result: SettlementResult;
  readonly needsUnrecordedConfirmation: boolean;
  readonly chargesToday: readonly ChargeToday[];
};

/**
 * 今日が引き落とし日（その月にない日は月末日）に当たる、定期支出の行（Issue #122）。
 * 毎月の項目は毎月、まとめ払い積立は引き落とし月だけが対象。毎月の項目のうち、今回の金額が 0 円の行
 * （今月は発生しない不定期など）は引き落としがないので除く。
 * 精算の計算は、今日が「前回の精算日の翌日〜今日」に入るとき、今日の引き落としを済んだものとして扱う。
 * 画面はこれを見て、銀行アプリの残高に反映済みかを確定の前に確かめさせる。
 * 前回の精算日（初回はセットアップの日）が今日なら、今日の分は計算に入らないので返さない。
 * 「まだ反映されていない」と選ばれた行（unreflected）は、もう確かめてあるので返さない
 */
export const chargesToday = (
  lines: readonly CostLine[],
  lastSettledOn: PlainDate,
  today: PlainDate,
  unreflected: readonly RecurringCostId[],
): readonly ChargeToday[] => {
  if (!DateRange.contains(DateRange.afterThrough(lastSettledOn, today), today)) {
    return [];
  }
  const month = PlainMonth.of(today);
  const chargedToday = (line: CostLine): boolean => {
    if (line.source === "adhoc" || dayIn(month, line.source.chargeDay) !== today) {
      return false;
    }
    if (line.source.kind === "annual_reserve") {
      return isChargeMonth(line.source.schedule, month);
    }
    return line.state === "confirmed" && line.amount > 0;
  };
  return lines.flatMap((line) =>
    line.source !== "adhoc" && chargedToday(line) && !unreflected.includes(line.source.id)
      ? [{ recurringCostId: line.source.id, name: line.name }]
      : [],
  );
};

export type DraftView = {
  readonly draft: StoredDraft;
  readonly isFirstSettlement: boolean;
  readonly samePayPeriod: boolean;
  readonly defaultSalary: BoundedYen;
  readonly previousActuals: readonly {
    readonly recurringCostId: RecurringCostId;
    readonly amount: NonNegativeYen;
  }[];
  readonly occasionalHints: readonly RecurringCostId[];
  readonly renewalReminders: readonly RecurringCostId[];
  readonly stale: boolean;
  readonly cardsChanged: boolean;
  readonly activeCards: readonly { readonly id: CardId; readonly name: NonEmptyText }[];
  /** 写した残高に反映されているかを選ばせる定期支出（要件 §5.3-3） */
  readonly recentCharges: readonly RecentCharge[];
  readonly nextVariableBudget: BoundedYen | null;
  readonly nextSweepRule: SweepRule;
  readonly preview: Result<DraftPreview, readonly CompletionError[]>;
};

export const activeRecurringCosts = (
  costs: readonly RecurringCostEntry[],
): readonly RecurringCost[] => costs.filter((c) => c.archivedAt === null);

export type PreparedCompletion = {
  readonly context: DraftContext;
  readonly draft: StoredDraft;
  readonly activeCosts: readonly RecurringCost[];
  readonly activeCards: readonly { readonly id: CardId; readonly name: NonEmptyText }[];
  readonly refreshedLines: readonly CostLine[];
  readonly refreshedDraft: StoredDraft;
  readonly outflow: SignedBoundedYen;
  readonly nextBudget: Result<
    { readonly boxes: readonly CycleBudgetBox[]; readonly total: BoundedYen },
    { readonly type: "AboveTotalLimit" }
  >;
  readonly completionContextOf: (boxes: readonly CycleBudgetBox[]) => CompletionContext;
};

/** 精算の下書きと次のサイクルの計算に必要な検証を 1 か所にまとめる */
export const prepareCompletion = (
  context: DraftContext | null,
  today: PlainDate,
): Result<
  PreparedCompletion,
  NotSetUp | DraftNotFound | CalendarOutOfRange | OutflowOutOfRange
> => {
  if (context === null) {
    return Result.err({ type: "NotSetUp" } satisfies NotSetUp);
  }
  if (context.draft === null) {
    return Result.err({ type: "DraftNotFound" } satisfies DraftNotFound);
  }
  const { settings, cycle, draft } = context;
  const target = settlementTargetDate(today, settings.payday, settings.reminderOffsetDays);
  if (target.isErr()) {
    return Result.err({ type: "CalendarOutOfRange" } satisfies CalendarOutOfRange);
  }
  const outflow = previousOutflow(context.checkedOutflows);
  if (outflow.isErr()) {
    return Result.err({ type: "OutflowOutOfRange" } satisfies OutflowOutOfRange);
  }
  const activeCosts = activeRecurringCosts(context.recurringCosts);
  const activeCards = context.cards.flatMap((c) =>
    c.archivedAt === null ? [{ id: c.id, name: c.name }] : [],
  );
  const activeCardIds = activeCards.map((c) => c.id);
  const refreshedLines = refreshCostLines(draft.costLines, activeCosts);
  const refreshedDraft: StoredDraft = { ...draft, costLines: refreshedLines };
  const nextBudget = buildCycleBudgetBoxes(context.budgetBoxes, today, target.value);
  return Result.ok({
    context,
    draft,
    activeCosts,
    activeCards,
    refreshedLines,
    refreshedDraft,
    outflow: outflow.value,
    nextBudget,
    completionContextOf: (boxes) => ({
      cycle,
      current: {
        cycleId: cycle.id,
        expenseTotal: context.expenseTotal,
        fromSavingsTotal: context.fromSavingsTotal,
      },
      activeCards: activeCardIds,
      previousOutflow: outflow.value,
      previous: context.previousActuals,
      reserveHistory: context.reserveHistory,
      dates: {
        lastSettledOn: PlainDate.fromInstant(cycle.startedAt),
        today,
        payday: settings.payday,
      },
      next: { boxes, rule: settings.sweepRule },
    }),
  });
};

export const buildDraft = (
  context: DraftContext | null,
  today: PlainDate,
): Result<DraftView, NotSetUp | DraftNotFound | CalendarOutOfRange | OutflowOutOfRange> => {
  const prepared = prepareCompletion(context, today);
  if (prepared.isErr()) {
    return prepared;
  }
  const {
    context: ctx,
    draft,
    activeCosts,
    activeCards,
    refreshedLines,
    refreshedDraft,
    nextBudget,
    completionContextOf,
  } = prepared.value;
  const { settings, cycle } = ctx;
  const activeCardIds = activeCards.map((c) => c.id);
  const pm = payMonth(today, settings.payday);
  const balances = draft.balances;
  const lastSettledOn = PlainDate.fromInstant(cycle.startedAt);
  const unreflectedCosts = balances?.unreflectedCosts ?? [];
  const variableIds = new Set(
    refreshedLines.flatMap((line) =>
      line.source !== "adhoc" && line.source.kind === "variable" ? [line.source.id] : [],
    ),
  );
  const preview = nextBudget.isErr()
    ? Result.err([{ type: "VariableBudgetOutOfRange" } satisfies CompletionError])
    : ReadySettlement.validateForCompletion(
        refreshedDraft,
        completionContextOf(nextBudget.value.boxes),
        { lowVariable: true, samePayPeriod: true, unrecorded: true },
      ).map((ready) => {
        const result = computeSettlement(ready);
        return {
          result,
          needsUnrecordedConfirmation: needsUnrecordedConfirmation(result.unrecordedAmount),
          chargesToday: chargesToday(refreshedLines, lastSettledOn, today, unreflectedCosts),
        };
      });

  return Result.ok({
    draft: refreshedDraft,
    isFirstSettlement: ctx.previousSettlementId === null,
    samePayPeriod: samePayPeriod(lastSettledOn, today, settings.payday),
    defaultSalary: settings.defaultSalary,
    previousActuals: [...ctx.previousActuals.entries()].flatMap(([recurringCostId, amount]) =>
      variableIds.has(recurringCostId) ? [{ recurringCostId, amount }] : [],
    ),
    occasionalHints: occasionalHints(activeCosts, ctx.previousActuals),
    renewalReminders: pm.isOk() ? renewalReminders(activeCosts, pm.value) : [],
    stale: balances !== null && balances.atChangeCount !== cycle.expenseChangeCount,
    cardsChanged: balances !== null && !sameCards(balances.balances, activeCardIds),
    activeCards,
    recentCharges: recentCharges(
      refreshedLines,
      DateRange.afterThrough(lastSettledOn, today),
      today,
      unreflectedCosts,
    ),
    nextVariableBudget: nextBudget.isOk() ? nextBudget.value.total : null,
    nextSweepRule: settings.sweepRule,
    preview,
  });
};

/** 精算の下書きの取得（GET /api/settlement/draft）。無ければ DraftNotFound */
export const getSettlementDraft = async (
  deps: SettlementDeps,
): Promise<Result<DraftView, NotSetUp | DraftNotFound | CalendarOutOfRange | OutflowOutOfRange>> =>
  buildDraft(await deps.settlements.loadDraftContext(), PlainDate.fromInstant(deps.clock.now()));

/** 精算の開始・再開（POST /api/settlement/draft）。無ければ作り、あればそのまま返す */
export const startSettlement = async (
  deps: SettlementDeps,
): Promise<
  Result<DraftView, NotSetUp | DraftNotFound | CalendarOutOfRange | OutflowOutOfRange>
> => {
  const now = deps.clock.now();
  const context = await deps.settlements.loadDraftContext();
  if (context !== null && context.draft === null) {
    const active = activeRecurringCosts(context.recurringCosts);
    await deps.settlements.startDraft(context.cycle.id, initialCostLines(active), now);
    return buildDraft(await deps.settlements.loadDraftContext(), PlainDate.fromInstant(now));
  }
  return buildDraft(context, PlainDate.fromInstant(now));
};
