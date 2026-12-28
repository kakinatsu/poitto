import { Result } from "better-result";
import type { CycleBudgetBox } from "../budget/budget-box";
import { variableBudget } from "../budget/budget-box";
import type { CycleTotal } from "../budget/dashboard";
import { DateRange } from "../calendar/date-range";
import { type DayOfMonth, nextPaydayAfter, samePayPeriod } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import type { CardId, CycleId, RecurringCostId } from "../ids";
import { type BoundedYen, type SignedBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import {
  annualReserveBalance,
  chargedCostTotal,
  pendingCostTotal,
  type ReserveHistory,
  unreflectedCostTotal,
} from "../recurring-cost/charged-cost";
import {
  type ConfirmedCostLine,
  type CostLine,
  type LowVariableWarning,
  lowVariableWarnings,
  type PreviousActuals,
} from "../recurring-cost/cost-line";
import { type Balances, sameCards } from "./balances";
import { computeSettlement } from "./compute-settlement";
import type { BalancesEntry, SettlementDraft } from "./settlement-draft";
import type { SweepRule } from "./sweep-rule";
import { needsUnrecordedConfirmation } from "./unrecorded";

/** 確定の検証に使う、下書きの外の値（domain-design §3.5） */
export type CompletionContext = {
  readonly cycle: OpenCycle;
  /** 今のサイクルの支出合計と、そのうち貯金から出した額 */
  readonly current: {
    readonly cycleId: CycleId;
    readonly expenseTotal: CycleTotal;
    readonly fromSavingsTotal: CycleTotal;
  };
  /** 残高を写すべきカード（アーカイブしていないもの） */
  readonly activeCards: readonly CardId[];
  /** 前回の外への振替（schema §5.4）。初回は 0 */
  readonly previousOutflow: SignedBoundedYen;
  /** 低い変動費の確認（domain-design §3.3）に使う */
  readonly previous: PreviousActuals;
  /** 年払いの積立残高（domain-design §3.3）に使う */
  readonly reserveHistory: ReserveHistory;
  readonly dates: {
    /** 前回の精算日。初回はセットアップの日 */
    readonly lastSettledOn: PlainDate;
    readonly today: PlainDate;
    readonly payday: DayOfMonth;
  };
  readonly next: { readonly boxes: readonly CycleBudgetBox[]; readonly rule: SweepRule };
};

/** 確認ダイアログで同意したか（要件 §5.3） */
export type Acknowledged = {
  readonly lowVariable: boolean;
  readonly samePayPeriod: boolean;
  readonly unrecorded: boolean;
};

/** 精算を確定できない理由（domain-design §3.5） */
export type CompletionError =
  // 下書き・合計が cycle のものでない。ほかの検査の前に、これだけを返す
  | { readonly type: "CycleMismatch" }
  | { readonly type: "SalaryMissing" }
  | { readonly type: "CostLineUnconfirmed"; readonly name: NonEmptyText }
  // 確定した行の合計か、行から求めた額（期間中に引き落とされた額・未引き落とし・年払いの積立残高・未反映の額）が
  // 合計の上限（1兆円）を超える
  | { readonly type: "CostTotalOutOfRange" }
  | { readonly type: "BalancesMissing" }
  // 支出の変更回数が一致しない（schema §4.4）
  | { readonly type: "BalancesStale" }
  // 写したカードと、今のカードの組が一致しない
  | { readonly type: "BalancesCardsChanged" }
  | {
      readonly type: "LowVariableNotAcknowledged";
      readonly warnings: readonly LowVariableWarning[];
    }
  // サイクル開始日より後、当日までに給料日がなく、未確認
  | { readonly type: "SamePayPeriodNotAcknowledged" }
  // 今のサイクルか次のサイクルの、予算の枠の合計が合計の上限（1兆円）を超える
  | { readonly type: "VariableBudgetOutOfRange" }
  // 記録漏れがマイナスか 5,000 円以上で、未確認
  | { readonly type: "UnrecordedNotAcknowledged"; readonly unrecordedAmount: Yen };

type ReadyFields = {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly ConfirmedCostLine[];
  readonly costTotal: BoundedYen;
  readonly expenseTotal: CycleTotal;
  readonly fromSavingsTotal: CycleTotal;
  readonly openingNetBalance: SignedBoundedYen;
  readonly previousOutflow: SignedBoundedYen;
  readonly balances: Balances;
  readonly unreflectedCosts: readonly RecurringCostId[];
  readonly currentVariableBudget: BoundedYen;
  readonly nextVariableBudget: BoundedYen;
  readonly chargedCostTotal: BoundedYen;
  readonly pendingCostTotal: BoundedYen;
  readonly annualReserveBalance: BoundedYen;
  readonly unreflectedCostTotal: BoundedYen;
  readonly settledOn: PlainDate;
  readonly rule: SweepRule;
};

/**
 * 入力がすべて揃い、古くなっていない精算の入力（domain-design §3.5）。
 * 作れるのは validateForCompletion だけ。#validated があるので、同じ形のオブジェクトリテラルも代入できない。
 * 期間中に引き落とされた定期支出・未引き落とし・年払いの積立残高・未反映の額は、期間の長さや履歴の件数で
 * 上限を超えうるので、検証で求めて持つ。こうすると computeSettlement は失敗しない（domain-design §1.2）。
 */
export class ReadySettlement {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly ConfirmedCostLine[];
  /** 確定した行の合計 */
  readonly costTotal: BoundedYen;
  /** 当サイクルの支出合計 */
  readonly expenseTotal: CycleTotal;
  /** 当サイクルの、貯金から出す印を付けた支出の合計 */
  readonly fromSavingsTotal: CycleTotal;
  /** 前回の正味残高 */
  readonly openingNetBalance: SignedBoundedYen;
  readonly previousOutflow: SignedBoundedYen;
  readonly balances: Balances;
  /** 引き落とし日を過ぎたが、写した残高にまだ反映されていない定期支出 */
  readonly unreflectedCosts: readonly RecurringCostId[];
  /** 当サイクルの枠の合計 */
  readonly currentVariableBudget: BoundedYen;
  /** 次のサイクルの枠の合計 */
  readonly nextVariableBudget: BoundedYen;
  /** 前回の精算日の翌日〜今日に引き落とされた定期支出 */
  readonly chargedCostTotal: BoundedYen;
  /** 今日の翌日〜次の給料日の前日に引き落とされる定期支出 */
  readonly pendingCostTotal: BoundedYen;
  readonly annualReserveBalance: BoundedYen;
  /** 引き落とし済みと数えたうち、写した残高にまだ反映されていない額 */
  readonly unreflectedCostTotal: BoundedYen;
  readonly settledOn: PlainDate;
  readonly rule: SweepRule;
  readonly #validated = true;

  private constructor(fields: ReadyFields) {
    this.salary = fields.salary;
    this.extraIncome = fields.extraIncome;
    this.costLines = fields.costLines;
    this.costTotal = fields.costTotal;
    this.expenseTotal = fields.expenseTotal;
    this.fromSavingsTotal = fields.fromSavingsTotal;
    this.openingNetBalance = fields.openingNetBalance;
    this.previousOutflow = fields.previousOutflow;
    this.balances = fields.balances;
    this.unreflectedCosts = fields.unreflectedCosts;
    this.currentVariableBudget = fields.currentVariableBudget;
    this.nextVariableBudget = fields.nextVariableBudget;
    this.chargedCostTotal = fields.chargedCostTotal;
    this.pendingCostTotal = fields.pendingCostTotal;
    this.annualReserveBalance = fields.annualReserveBalance;
    this.unreflectedCostTotal = fields.unreflectedCostTotal;
    this.settledOn = fields.settledOn;
    this.rule = fields.rule;
  }

  /** 検証を通った値であること。#validated を読む経路がないと TS が未使用とみなすため、公開する */
  get isValidated(): boolean {
    return this.#validated;
  }

  /**
   * 精算を確定できるかを検証する（要件 §5.3、schema §4.4・§5.1）。
   * 失敗は最初の 1 つで止めず、すべてを返す。記録漏れの確認だけは、ほかがすべて揃ったときに判定する。
   */
  static validateForCompletion(
    draft: SettlementDraft,
    context: CompletionContext,
    acknowledged: Acknowledged,
  ): Result<ReadySettlement, readonly CompletionError[]> {
    const { cycle, dates } = context;
    // 別のサイクルの値が混ざると、ほかの検査の結果にも意味がないので、ここで止める
    if (draft.cycleId !== cycle.id || context.current.cycleId !== cycle.id) {
      return Result.err([{ type: "CycleMismatch" }]);
    }
    const salary = checkSalary(draft);
    const costs = checkCostLines(draft, context);
    const balances = checkBalances(draft, context);
    const lowVariable = checkLowVariable(draft.costLines, context, acknowledged.lowVariable);
    const payPeriod = checkSamePayPeriod(context, acknowledged.samePayPeriod);
    const budgets = checkVariableBudgets(context);

    if (
      salary.isOk() &&
      costs.isOk() &&
      balances.isOk() &&
      lowVariable.isOk() &&
      payPeriod.isOk() &&
      budgets.isOk()
    ) {
      const ready = new ReadySettlement({
        salary: salary.value,
        extraIncome: draft.extraIncome,
        ...costs.value,
        expenseTotal: context.current.expenseTotal,
        fromSavingsTotal: context.current.fromSavingsTotal,
        openingNetBalance: cycle.openingNetBalance,
        previousOutflow: context.previousOutflow,
        balances: balances.value.balances,
        unreflectedCosts: balances.value.unreflectedCosts,
        ...budgets.value,
        settledOn: dates.today,
        rule: context.next.rule,
      });
      return checkUnrecorded(ready, acknowledged.unrecorded);
    }
    return Result.err([
      ...errorsOf(salary),
      ...errorsOf(costs),
      ...errorsOf(balances),
      ...errorsOf(lowVariable),
      ...errorsOf(payPeriod),
      ...errorsOf(budgets),
    ]);
  }
}

type Check<T> = Result<T, readonly CompletionError[]>;

const errorsOf = <T>(check: Check<T>): readonly CompletionError[] =>
  check.isErr() ? check.error : [];

const checkSalary = (draft: SettlementDraft): Check<BoundedYen> =>
  draft.salary === null ? Result.err([{ type: "SalaryMissing" }]) : Result.ok(draft.salary);

type CostTotals = {
  readonly costLines: readonly ConfirmedCostLine[];
  readonly costTotal: BoundedYen;
  readonly chargedCostTotal: BoundedYen;
  readonly pendingCostTotal: BoundedYen;
  readonly annualReserveBalance: BoundedYen;
  readonly unreflectedCostTotal: BoundedYen;
};

const costTotalOutOfRange = (): readonly CompletionError[] => [{ type: "CostTotalOutOfRange" }];

/**
 * すべての行が確定していれば、行の合計と、行から求めた 4 つの額（要件 §6）。
 * - 期間中に引き落とされた定期支出：前回の精算日の翌日〜今日
 * - 未反映：そのうち、写した残高にまだ反映されていないと選ばれたもの
 * - 未引き落とし：今日の翌日〜次の給料日の前日。暦の上限で次の給料日が無ければ、今日の翌日から暦の上限まで
 */
const checkCostLines = (
  { costLines: lines, balances }: SettlementDraft,
  context: CompletionContext,
): Check<CostTotals> => {
  const confirmed = lines.flatMap((line) => (line.state === "confirmed" ? [line] : []));
  if (confirmed.length !== lines.length) {
    return Result.err(
      lines.flatMap((line): readonly CompletionError[] =>
        line.state === "unconfirmed" ? [{ type: "CostLineUnconfirmed", name: line.name }] : [],
      ),
    );
  }
  const { lastSettledOn, today, payday } = context.dates;
  const pending = nextPaydayAfter(today, payday).match({
    ok: (next) => DateRange.between(today, next),
    err: () => DateRange.afterThrough(today, PlainDate.max),
  });
  const period = DateRange.afterThrough(lastSettledOn, today);
  return Result.gen(function* () {
    const costTotal = yield* Yen.sumBounded(confirmed.map((line) => line.amount));
    const charged = yield* chargedCostTotal(confirmed, period);
    const unreflected = yield* unreflectedCostTotal(
      confirmed,
      period,
      // Stryker disable next-line ArrayDeclaration: 残高がなければ checkBalances が必ず失敗し、この額は使われない
      balances?.unreflectedCosts ?? [],
    );
    const pendingTotal = yield* pendingCostTotal(confirmed, pending);
    const reserve = yield* annualReserveBalance(confirmed, context.reserveHistory, today);
    return Result.ok({
      costLines: confirmed,
      costTotal,
      chargedCostTotal: charged,
      pendingCostTotal: pendingTotal,
      annualReserveBalance: reserve,
      unreflectedCostTotal: unreflected,
    });
  }).mapError(costTotalOutOfRange);
};

/** 残高を写していて、写した後に支出が変わっておらず、写したカードが今のカードと同じ（schema §4.4） */
const checkBalances = (
  draft: SettlementDraft,
  context: CompletionContext,
): Check<BalancesEntry> => {
  if (draft.balances === null) {
    return Result.err([{ type: "BalancesMissing" }]);
  }
  const { balances, atChangeCount } = draft.balances;
  const stale: readonly CompletionError[] =
    atChangeCount === context.cycle.expenseChangeCount ? [] : [{ type: "BalancesStale" }];
  const cardsChanged: readonly CompletionError[] = sameCards(balances, context.activeCards)
    ? []
    : [{ type: "BalancesCardsChanged" }];
  const errors = [...stale, ...cardsChanged];
  return errors.length === 0 ? Result.ok(draft.balances) : Result.err(errors);
};

/** 低い変動費の確認ダイアログを、サーバーでも求める（要件 §5.3-2） */
const checkLowVariable = (
  lines: readonly CostLine[],
  context: CompletionContext,
  acknowledged: boolean,
): Check<void> => {
  const warnings = lowVariableWarnings(lines, context.previous);
  return warnings.length === 0 || acknowledged
    ? Result.ok()
    : Result.err([{ type: "LowVariableNotAcknowledged", warnings }]);
};

/** 同一給料期間内での再精算確認（要件 §5.3） */
const checkSamePayPeriod = (context: CompletionContext, acknowledged: boolean): Check<void> =>
  acknowledged ||
  !samePayPeriod(
    PlainDate.fromInstant(context.cycle.startedAt),
    context.dates.today,
    context.dates.payday,
  )
    ? Result.ok()
    : Result.err([{ type: "SamePayPeriodNotAcknowledged" }]);

type Budgets = {
  readonly currentVariableBudget: BoundedYen;
  readonly nextVariableBudget: BoundedYen;
};

/** 当サイクル・次のサイクルの変動費の枠（要件 §6）。枠の数は型で抑えられないので、合計を確かめる */
const checkVariableBudgets = (context: CompletionContext): Check<Budgets> =>
  Result.gen(function* () {
    const currentVariableBudget = yield* variableBudget(context.cycle.boxes);
    const nextVariableBudget = yield* variableBudget(context.next.boxes);
    return Result.ok({ currentVariableBudget, nextVariableBudget });
  }).mapError((): readonly CompletionError[] => [{ type: "VariableBudgetOutOfRange" }]);

/** 記録漏れの確認（要件 §5.3-4）。ほかの入力がすべて揃って、記録漏れを計算できるときだけ判定する */
const checkUnrecorded = (ready: ReadySettlement, acknowledged: boolean): Check<ReadySettlement> => {
  const { unrecordedAmount } = computeSettlement(ready);
  return acknowledged || !needsUnrecordedConfirmation(unrecordedAmount)
    ? Result.ok(ready)
    : Result.err([{ type: "UnrecordedNotAcknowledged", unrecordedAmount }]);
};
