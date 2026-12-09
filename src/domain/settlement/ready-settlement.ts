import { Result } from "better-result";
import { type DayOfMonth, samePayPeriod } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import { type BoundedYen, type NonNegativeYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import {
  type CostLine,
  type LowVariableWarning,
  lowVariableWarnings,
  type PreviousActuals,
} from "../recurring-cost/cost-line";
import type { CurrentCycleTotals, SettlementDraft } from "./settlement-draft";
import type { SweepRule } from "./sweep-rule";

/** 精算を確定できない理由（domain-design §3.5） */
export type CompletionError =
  // 下書き・日次入力の合計が、渡したサイクルのものでない。ほかの検査の前に、これだけを返す
  | { readonly type: "CycleMismatch" }
  | { readonly type: "SamePayPeriodNotAcknowledged" }
  | { readonly type: "SalaryMissing" }
  | { readonly type: "CostLineUnconfirmed"; readonly name: NonEmptyText }
  | { readonly type: "CostTotalOutOfRange" } // 確定した行の合計が合計の上限（1兆円）を超える
  | { readonly type: "DebitBalanceMissing" }
  | { readonly type: "DebitBalanceStale" } // 変更回数が一致しない（schema §4.4）
  | { readonly type: "ExternalMissing" }
  | { readonly type: "ExternalTotalChanged"; readonly latest: NonNegativeYen } // 合計が一致しない（schema §5.1）
  | {
      readonly type: "LowVariableNotAcknowledged";
      readonly warnings: readonly LowVariableWarning[];
    };

export type NextCycleSettings = {
  readonly variableBudget: BoundedYen;
  readonly rule: SweepRule;
};

/**
 * 入力がすべて揃い、古くなっていない精算の入力（domain-design §3.5）。
 * 作れるのは validateForCompletion だけ。#validated があるので、同じ形のオブジェクトリテラルも代入できない。
 */
export class ReadySettlement {
  readonly salary: BoundedYen;
  readonly extraIncome: BoundedYen;
  /** 確定した行の合計 */
  readonly costTotal: BoundedYen;
  readonly debitOpeningBalance: BoundedYen;
  readonly topUpTotal: BoundedYen;
  readonly debitRecordedTotal: BoundedYen;
  readonly debitActualBalance: BoundedYen;
  readonly externalActual: BoundedYen;
  readonly nextVariableBudget: BoundedYen;
  readonly rule: SweepRule;
  readonly #validated = true;

  private constructor(fields: Omit<ReadySettlement, "isValidated">) {
    this.salary = fields.salary;
    this.extraIncome = fields.extraIncome;
    this.costTotal = fields.costTotal;
    this.debitOpeningBalance = fields.debitOpeningBalance;
    this.topUpTotal = fields.topUpTotal;
    this.debitRecordedTotal = fields.debitRecordedTotal;
    this.debitActualBalance = fields.debitActualBalance;
    this.externalActual = fields.externalActual;
    this.nextVariableBudget = fields.nextVariableBudget;
    this.rule = fields.rule;
  }

  /** 検証を通った値であること。#validated を読む経路がないと TS が未使用とみなすため、公開する */
  get isValidated(): boolean {
    return this.#validated;
  }

  /**
   * 精算を確定できるかを検証する（要件 §5.3-6、schema §4.4・§5.1）。
   * 失敗は最初の 1 つで止めず、すべてを返す（domain-design §9）。
   */
  static validateForCompletion(
    draft: SettlementDraft,
    cycle: OpenCycle,
    current: CurrentCycleTotals,
    next: NextCycleSettings,
    previous: PreviousActuals,
    paydayCheck: { readonly today: PlainDate; readonly payday: DayOfMonth },
    acknowledged: { readonly lowVariable: boolean; readonly samePayPeriod: boolean },
  ): Result<ReadySettlement, readonly CompletionError[]> {
    // 別のサイクルの値が混ざると、実残高と開始残高などが食い違った精算になる。
    // その組では、ほかの検査の結果にも意味がないので、ここで止める
    if (draft.cycleId !== cycle.id || current.cycleId !== cycle.id) {
      return Result.err([{ type: "CycleMismatch" }]);
    }
    const salary = checkSalary(draft);
    const costs = checkCostLines(draft.costLines);
    const debit = checkDebitBalance(draft, cycle);
    const external = checkExternal(draft, current);
    const lowVariable = checkLowVariable(draft.costLines, previous, acknowledged.lowVariable);

    const payday = checkSamePayPeriod(cycle, paydayCheck, acknowledged.samePayPeriod);

    if (
      salary.isOk() &&
      costs.isOk() &&
      debit.isOk() &&
      external.isOk() &&
      lowVariable.isOk() &&
      payday.isOk()
    ) {
      return Result.ok(
        new ReadySettlement({
          salary: salary.value,
          extraIncome: draft.extraIncome,
          costTotal: costs.value,
          debitOpeningBalance: cycle.debitOpeningBalance,
          topUpTotal: current.topUpTotal,
          debitRecordedTotal: current.debitRecordedTotal,
          debitActualBalance: debit.value,
          externalActual: external.value,
          nextVariableBudget: next.variableBudget,
          rule: next.rule,
        }),
      );
    }
    return Result.err([
      ...errorsOf(salary),
      ...errorsOf(costs),
      ...errorsOf(debit),
      ...errorsOf(external),
      ...errorsOf(lowVariable),
      ...errorsOf(payday),
    ]);
  }
}

type Check<T> = Result<T, readonly CompletionError[]>;

const errorsOf = <T>(check: Check<T>): readonly CompletionError[] =>
  check.isErr() ? check.error : [];

const checkSalary = (draft: SettlementDraft): Check<BoundedYen> =>
  draft.salary === null ? Result.err([{ type: "SalaryMissing" }]) : Result.ok(draft.salary);

/** すべての行が確定していれば、その合計（要件 §6 今月の定期支出・臨時固定費の実績合計） */
const checkCostLines = (lines: readonly CostLine[]): Check<BoundedYen> => {
  const confirmed = lines.flatMap((line) => (line.state === "confirmed" ? [line] : []));
  const unconfirmed = lines.flatMap((line): readonly CompletionError[] =>
    line.state === "unconfirmed" ? [{ type: "CostLineUnconfirmed", name: line.name }] : [],
  );
  return confirmed.length === lines.length
    ? Yen.sumBounded(confirmed.map((line) => line.amount)).mapError(
        (): readonly CompletionError[] => [{ type: "CostTotalOutOfRange" }],
      )
    : Result.err(unconfirmed);
};

/** 実残高が入力済みで、入力後にデビット支出・途中補充が変わっていない（schema §4.4） */
const checkDebitBalance = (draft: SettlementDraft, cycle: OpenCycle): Check<BoundedYen> => {
  if (draft.debitBalance === null) {
    return Result.err([{ type: "DebitBalanceMissing" }]);
  }
  return draft.debitBalance.atChangeCount === cycle.debitChangeCount
    ? Result.ok(draft.debitBalance.balance)
    : Result.err([{ type: "DebitBalanceStale" }]);
};

/** 外部払いの実績が確認済みで、確認後に外部払いの合計が変わっていない（schema §5.1） */
const checkExternal = (draft: SettlementDraft, current: CurrentCycleTotals): Check<BoundedYen> => {
  if (draft.external === null) {
    return Result.err([{ type: "ExternalMissing" }]);
  }
  return draft.external.recordedTotal === current.externalRecordedTotal
    ? Result.ok(draft.external.actual)
    : Result.err([{ type: "ExternalTotalChanged", latest: current.externalRecordedTotal }]);
};

/** 低い変動費の確認ダイアログを、サーバーでも求める（要件 §5.3-2、domain-design §9） */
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
  check: { readonly today: PlainDate; readonly payday: DayOfMonth },
  acknowledged: boolean,
): Check<void> =>
  acknowledged || !samePayPeriod(PlainDate.fromInstant(cycle.startedAt), check.today, check.payday)
    ? Result.ok()
    : Result.err([{ type: "SamePayPeriodNotAcknowledged" }]);
