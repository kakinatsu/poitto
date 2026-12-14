import { Result } from "better-result";
import type { CycleBudgetBox } from "../budget/budget-box";
import type { CycleTotal } from "../budget/dashboard";
import { type DayOfMonth, nextPaydayAfter, samePayPeriod } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { type DateRange, dateRangeAfter, dateRangeBetweenExclusive } from "../calendar/weekday";
import type { OpenCycle } from "../cycle/net-cycle";
import type { CardId, CycleId } from "../ids";
import { type BoundedYen, type NonNegativeCalcYen, type SignedBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { LowVariableWarning, PreviousActuals } from "../recurring-cost/cost-line";
import { chargedCostTotal, type ReserveHistory } from "../recurring-cost/cost-schedule";
import {
  type ConfirmedCostLine,
  type CostLine,
  lowVariableWarnings,
} from "../recurring-cost/recurring-cost-line";
import {
  type Balances,
  type BalancesEntry,
  expectedNetBalance,
  needsUnrecordedConfirmation,
  netBalance,
  unrecordedAmount,
} from "./balances";
import type { SweepRule } from "./sweep-rule";

/** ウィザードのステップ（要件 §5.3、domain-design §3.5） */
export type WizardStep = 1 | 2 | 3 | 4 | 5;

/** 精算の下書き。未入力を含む（domain-design §3.5） */
export type SettlementDraft = {
  readonly cycleId: CycleId;
  readonly currentStep: WizardStep;
  readonly salary: BoundedYen | null;
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly CostLine[];
  readonly balances: BalancesEntry | null;
};

export type CompletionContext = {
  readonly cycle: OpenCycle;
  readonly current: { readonly cycleId: CycleId; readonly expenseTotal: CycleTotal };
  readonly activeCards: readonly CardId[];
  readonly previousOutflow: SignedBoundedYen;
  readonly previous: PreviousActuals;
  readonly reserveHistory: ReserveHistory;
  readonly dates: {
    readonly lastSettledOn: PlainDate;
    readonly today: PlainDate;
    readonly payday: DayOfMonth;
  };
  readonly next: { readonly boxes: readonly CycleBudgetBox[]; readonly rule: SweepRule };
};

export type Acknowledged = {
  readonly lowVariable: boolean;
  readonly samePayPeriod: boolean;
  readonly unrecorded: boolean;
};

/** 精算を確定できない理由（domain-design §3.5） */
export type CompletionError =
  | { readonly type: "CycleMismatch" }
  | { readonly type: "SalaryMissing" }
  | { readonly type: "CostLineUnconfirmed"; readonly name: NonEmptyText }
  | { readonly type: "CostTotalOutOfRange" }
  | { readonly type: "BalancesMissing" }
  | { readonly type: "BalancesStale" }
  | { readonly type: "BalancesCardsChanged" }
  | {
      readonly type: "LowVariableNotAcknowledged";
      readonly warnings: readonly LowVariableWarning[];
    }
  | { readonly type: "SamePayPeriodNotAcknowledged" }
  | { readonly type: "UnrecordedNotAcknowledged"; readonly unrecordedAmount: Yen };

const EMPTY_RANGE: DateRange = dateRangeBetweenExclusive(PlainDate.max, PlainDate.max);

/**
 * 入力がすべて揃い、古くなっていない精算の入力（domain-design §3.5）。
 * 作れるのは validateForCompletion だけ。#validated があるので、同じ形のオブジェクトリテラルも代入できない。
 */
export class ReadySettlement {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly ConfirmedCostLine[];
  readonly costTotal: BoundedYen;
  readonly expenseTotal: CycleTotal;
  readonly openingNetBalance: SignedBoundedYen;
  readonly previousOutflow: SignedBoundedYen;
  readonly balances: Balances;
  readonly currentVariableBudget: NonNegativeCalcYen;
  readonly nextVariableBudget: NonNegativeCalcYen;
  readonly charged: DateRange;
  readonly pending: DateRange;
  readonly reserveHistory: ReserveHistory;
  readonly settledOn: PlainDate;
  readonly rule: SweepRule;
  readonly #validated = true;

  private constructor(fields: Omit<ReadySettlement, "isValidated">) {
    this.salary = fields.salary;
    this.extraIncome = fields.extraIncome;
    this.costLines = fields.costLines;
    this.costTotal = fields.costTotal;
    this.expenseTotal = fields.expenseTotal;
    this.openingNetBalance = fields.openingNetBalance;
    this.previousOutflow = fields.previousOutflow;
    this.balances = fields.balances;
    this.currentVariableBudget = fields.currentVariableBudget;
    this.nextVariableBudget = fields.nextVariableBudget;
    this.charged = fields.charged;
    this.pending = fields.pending;
    this.reserveHistory = fields.reserveHistory;
    this.settledOn = fields.settledOn;
    this.rule = fields.rule;
  }

  /** 検証を通った値であること。#validated を読む経路がないと TS が未使用とみなすため、公開する */
  get isValidated(): boolean {
    return this.#validated;
  }

  /**
   * 精算を確定できるかを検証する（要件 §5.3-5、schema §4.4・§5.1、domain-design §3.5）。
   * 失敗は最初の 1 つで止めず、すべてを返す。記録漏れの確認は、ほかの入力がすべて揃ったときだけ判定する。
   */
  static validateForCompletion(
    draft: SettlementDraft,
    context: CompletionContext,
    acknowledged: Acknowledged,
  ): Result<ReadySettlement, readonly CompletionError[]> {
    if (draft.cycleId !== context.cycle.id || context.current.cycleId !== context.cycle.id) {
      return Result.err([{ type: "CycleMismatch" }]);
    }

    const charged = dateRangeAfter(context.dates.lastSettledOn, context.dates.today);
    const pending = nextPaydayAfter(context.dates.today, context.dates.payday).match({
      ok: (nextPay) => dateRangeBetweenExclusive(context.dates.today, nextPay),
      err: () => EMPTY_RANGE,
    });

    const salary = checkSalary(draft);
    const costs = checkCostLines(draft.costLines);
    const balances = checkBalances(draft, context.cycle, context.activeCards);
    const lowVariable = checkLowVariable(
      draft.costLines,
      context.previous,
      acknowledged.lowVariable,
    );
    const payday = checkSamePayPeriod(context.cycle, context.dates, acknowledged.samePayPeriod);

    const unrecorded: Check<void> =
      salary.isOk() && costs.isOk() && balances.isOk()
        ? checkUnrecorded(
            unrecordedAmount(
              expectedNetBalance({
                openingNetBalance: context.cycle.openingNetBalance,
                previousOutflow: context.previousOutflow,
                salary: salary.value,
                extraIncome: draft.extraIncome,
                chargedCostTotal: chargedCostTotal(costs.value.lines, charged),
                expenseTotal: context.current.expenseTotal,
              }),
              netBalance(balances.value),
            ),
            acknowledged.unrecorded,
          )
        : Result.ok();

    if (
      salary.isOk() &&
      costs.isOk() &&
      balances.isOk() &&
      lowVariable.isOk() &&
      payday.isOk() &&
      unrecorded.isOk()
    ) {
      return Result.ok(
        new ReadySettlement({
          salary: salary.value,
          extraIncome: draft.extraIncome,
          costLines: costs.value.lines,
          costTotal: costs.value.total,
          expenseTotal: context.current.expenseTotal,
          openingNetBalance: context.cycle.openingNetBalance,
          previousOutflow: context.previousOutflow,
          balances: balances.value,
          currentVariableBudget: Yen.sumCalc(context.cycle.boxes.map((b) => b.cycleAmount)),
          nextVariableBudget: Yen.sumCalc(context.next.boxes.map((b) => b.cycleAmount)),
          charged,
          pending,
          reserveHistory: context.reserveHistory,
          settledOn: context.dates.today,
          rule: context.next.rule,
        }),
      );
    }

    return Result.err([
      ...errorsOf(salary),
      ...errorsOf(costs),
      ...errorsOf(balances),
      ...errorsOf(lowVariable),
      ...errorsOf(payday),
      ...errorsOf(unrecorded),
    ]);
  }
}

type Check<T> = Result<T, readonly CompletionError[]>;

const errorsOf = <T>(check: Check<T>): readonly CompletionError[] =>
  check.isErr() ? check.error : [];

const checkSalary = (draft: SettlementDraft): Check<BoundedYen> =>
  draft.salary === null ? Result.err([{ type: "SalaryMissing" }]) : Result.ok(draft.salary);

const checkCostLines = (
  lines: readonly CostLine[],
): Check<{ readonly lines: readonly ConfirmedCostLine[]; readonly total: BoundedYen }> => {
  const confirmed = lines.flatMap((line) => (line.state === "confirmed" ? [line] : []));
  const unconfirmed = lines.flatMap((line): readonly CompletionError[] =>
    line.state === "unconfirmed" ? [{ type: "CostLineUnconfirmed", name: line.name }] : [],
  );
  return confirmed.length === lines.length
    ? Yen.sumBounded(confirmed.map((line) => line.amount))
        .map((total) => ({ lines: confirmed, total }))
        .mapError((): readonly CompletionError[] => [{ type: "CostTotalOutOfRange" }])
    : Result.err(unconfirmed);
};

const hasSameCardSet = (entryCards: Balances["cards"], activeCards: readonly CardId[]): boolean => {
  if (entryCards.length !== activeCards.length) {
    return false;
  }
  const activeSet = new Set(activeCards);
  const entryIds = new Set(entryCards.map((c) => c.cardId));
  return entryIds.size === activeSet.size && [...entryIds].every((id) => activeSet.has(id));
};

const checkBalances = (
  draft: SettlementDraft,
  cycle: OpenCycle,
  activeCards: readonly CardId[],
): Check<Balances> => {
  if (draft.balances === null) {
    return Result.err([{ type: "BalancesMissing" }]);
  }
  const stale: readonly CompletionError[] =
    draft.balances.atChangeCount === cycle.expenseChangeCount ? [] : [{ type: "BalancesStale" }];
  const cardsChanged: readonly CompletionError[] = hasSameCardSet(
    draft.balances.balances.cards,
    activeCards,
  )
    ? []
    : [{ type: "BalancesCardsChanged" }];
  const errors = [...stale, ...cardsChanged];
  return errors.length === 0 ? Result.ok(draft.balances.balances) : Result.err(errors);
};

const checkLowVariable = (
  lines: readonly CostLine[],
  previous: PreviousActuals,
  acknowledged: boolean,
): Check<void> => {
  const warnings = lowVariableWarnings(lines, previous);
  return warnings.length === 0 || acknowledged
    ? Result.ok()
    : Result.err([{ type: "LowVariableNotAcknowledged", warnings }]);
};

const checkSamePayPeriod = (
  cycle: OpenCycle,
  dates: { readonly today: PlainDate; readonly payday: DayOfMonth },
  acknowledged: boolean,
): Check<void> =>
  acknowledged || !samePayPeriod(PlainDate.fromInstant(cycle.startedAt), dates.today, dates.payday)
    ? Result.ok()
    : Result.err([{ type: "SamePayPeriodNotAcknowledged" }]);

const checkUnrecorded = (amount: Yen, acknowledged: boolean): Check<void> =>
  acknowledged || !needsUnrecordedConfirmation(amount)
    ? Result.ok()
    : Result.err([{ type: "UnrecordedNotAcknowledged", unrecordedAmount: amount }]);
