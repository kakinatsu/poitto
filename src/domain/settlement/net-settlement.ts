import { Result } from "better-result";
import type { CycleBudgetBox } from "../budget/box-dashboard";
import { type DayOfMonth, nextPaydayAfter, samePayPeriod } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { CycleId } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import {
  annualReserveBalance,
  type CostLine,
  chargedCostTotal,
  pendingCostTotal,
  type ReserveHistory,
} from "../recurring-cost/charge-period";
import {
  type LowVariableWarning,
  lowVariableWarnings,
  type PreviousActuals,
} from "../recurring-cost/cost-line";
import { allocate } from "./allocation";
import {
  type Balances,
  type CardId,
  cardTotal,
  needsUnrecordedConfirmation,
  netBalance,
} from "./net-balance";
import type { SweepRule } from "./sweep-rule";
import { buildTransfers } from "./transfer";

type Draft = {
  readonly cycleId: CycleId;
  readonly salary: BoundedYen | null;
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly CostLine[];
  readonly balances: { readonly atChangeCount: number; readonly balances: Balances } | null;
};
type Context = {
  readonly cycle: {
    readonly id: CycleId;
    readonly startedAt: Parameters<typeof PlainDate.fromInstant>[0];
    readonly openingNetBalance: Yen;
    readonly boxes: readonly CycleBudgetBox[];
    readonly expenseChangeCount: number;
  };
  readonly current: { readonly cycleId: CycleId; readonly expenseTotal: BoundedYen };
  readonly activeCards: readonly CardId[];
  readonly previousOutflow: Yen;
  readonly previous: PreviousActuals;
  readonly reserveHistory: ReserveHistory;
  readonly dates: {
    readonly lastSettledOn: PlainDate;
    readonly today: PlainDate;
    readonly payday: DayOfMonth;
  };
  readonly next: { readonly boxes: readonly CycleBudgetBox[]; readonly rule: SweepRule };
};
type Acknowledged = {
  readonly samePayPeriod: boolean;
  readonly lowVariable: boolean;
  readonly unrecorded: boolean;
};
export type CompletionError =
  | {
      readonly type:
        | "CycleMismatch"
        | "SalaryMissing"
        | "CostTotalOutOfRange"
        | "BalancesMissing"
        | "BalancesStale"
        | "BalancesCardsChanged"
        | "SamePayPeriodNotAcknowledged";
    }
  | { readonly type: "CostLineUnconfirmed"; readonly name: NonEmptyText }
  | {
      readonly type: "LowVariableNotAcknowledged";
      readonly warnings: readonly LowVariableWarning[];
    }
  | { readonly type: "UnrecordedNotAcknowledged"; readonly unrecordedAmount: Yen };
const budget = (boxes: readonly CycleBudgetBox[]) =>
  boxes.reduce((sum, box) => sum + box.cycleAmount, 0);
const calculate = (
  draft: Draft,
  context: Context,
  balances: Balances,
  salary: BoundedYen,
  costTotal: BoundedYen,
) => {
  const { today, lastSettledOn, payday } = context.dates;
  const lines = draft.costLines.filter((line) => line.state === "confirmed");
  const charged = PlainDate.addDays(lastSettledOn, 1).match({
    ok: (from) => chargedCostTotal(lines, { from, to: today }),
    err: () =>
      chargedCostTotal(
        lines.filter((line) => line.source === "adhoc"),
        { from: today, to: today },
      ),
  });
  const pending = nextPaydayAfter(today, payday).match({
    ok: (next) => next - 1,
    err: () => PlainDate.max,
  }) as PlainDate;
  const future = PlainDate.addDays(today, 1).match({
    ok: (from) => pendingCostTotal(lines, { from, to: pending }),
    err: () => Yen.zero,
  });
  const actual = netBalance(balances);
  const income = salary + draft.extraIncome;
  const expected = (context.cycle.openingNetBalance -
    context.previousOutflow +
    income -
    charged -
    context.current.expenseTotal) as Yen;
  const unrecordedAmount = (expected - actual) as Yen;
  const nextBudget = budget(context.next.boxes);
  const flowSweep = (income -
    costTotal -
    nextBudget +
    budget(context.cycle.boxes) -
    context.current.expenseTotal -
    unrecordedAmount) as Yen;
  const debitRefill = (nextBudget - balances.debit) as Yen;
  const mainRequired = (cardTotal(balances) +
    future +
    annualReserveBalance(lines, context.reserveHistory, today)) as Yen;
  const totalSweep = Math.min(flowSweep, balances.main - debitRefill - mainRequired) as Yen;
  const allocation = allocate(totalSweep, context.next.rule);
  return {
    netBalance: actual,
    chargedCostTotal: charged,
    previousOutflow: context.previousOutflow,
    expectedNetBalance: expected,
    unrecordedAmount,
    flowSweep,
    mainRequired,
    totalSweep,
    debitRefill,
    mainRemaining: (balances.main - debitRefill - totalSweep) as Yen,
    sweepReduction: (flowSweep - totalSweep) as Yen,
    allocation,
    transfers: buildTransfers({ allocation, debitRefill }, context.next.rule),
  };
};
export type SettlementResult = ReturnType<typeof calculate>;
export class ReadySettlement {
  readonly #result: SettlementResult;
  private constructor(result: SettlementResult) {
    this.#result = result;
  }
  get result() {
    return this.#result;
  }
  static validateForCompletion(
    draft: Draft,
    ctx: Context,
    ack: Acknowledged,
  ): Result<ReadySettlement, readonly CompletionError[]> {
    if (draft.cycleId !== ctx.cycle.id || ctx.current.cycleId !== ctx.cycle.id)
      return Result.err([{ type: "CycleMismatch" }]);
    const costs = Yen.sumBounded(
      draft.costLines.flatMap((line) => (line.state === "confirmed" ? [line.amount] : [])),
    );
    const entry = draft.balances;
    const cards = entry?.balances.cards.map((card) => card.cardId) ?? [];
    const warnings = lowVariableWarnings(draft.costLines, ctx.previous);
    const errors: readonly CompletionError[] = [
      ...(draft.salary === null ? [{ type: "SalaryMissing" as const }] : []),
      ...draft.costLines.flatMap((line) =>
        line.state === "unconfirmed"
          ? [{ type: "CostLineUnconfirmed" as const, name: line.name }]
          : [],
      ),
      ...(costs.isErr() ? [{ type: "CostTotalOutOfRange" as const }] : []),
      ...(entry === null ? [{ type: "BalancesMissing" as const }] : []),
      ...(entry && entry.atChangeCount !== ctx.cycle.expenseChangeCount
        ? [{ type: "BalancesStale" as const }]
        : []),
      ...(entry &&
      (cards.length !== ctx.activeCards.length ||
        new Set(cards).size !== cards.length ||
        ctx.activeCards.some((id) => !cards.includes(id)))
        ? [{ type: "BalancesCardsChanged" as const }]
        : []),
      ...(!ack.lowVariable && warnings.length
        ? [{ type: "LowVariableNotAcknowledged" as const, warnings }]
        : []),
      ...(!ack.samePayPeriod &&
      samePayPeriod(PlainDate.fromInstant(ctx.cycle.startedAt), ctx.dates.today, ctx.dates.payday)
        ? [{ type: "SamePayPeriodNotAcknowledged" as const }]
        : []),
    ];
    if (errors.length || entry === null || draft.salary === null || costs.isErr())
      return Result.err(errors);
    const result = calculate(draft, ctx, entry.balances, draft.salary, costs.value);
    return !ack.unrecorded && needsUnrecordedConfirmation(result.unrecordedAmount)
      ? Result.err([
          { type: "UnrecordedNotAcknowledged", unrecordedAmount: result.unrecordedAmount },
        ])
      : Result.ok(new ReadySettlement(result));
  }
}
export const computeSettlement = (ready: ReadySettlement): SettlementResult => ready.result;
