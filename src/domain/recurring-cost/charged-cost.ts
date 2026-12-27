import { Result } from "better-result";
import { DateRange } from "../calendar/date-range";
import { dayIn } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type NonNegativeYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { ConfirmedCostLine, CostLine, RecurringCostRef } from "./cost-line";

/** 過去の完了済み精算で、年払いの項目ごとに差し引いた額と、その精算日 */
export type ReserveHistory = ReadonlyMap<
  RecurringCostId,
  readonly { readonly settledOn: PlainDate; readonly amount: NonNegativeYen }[]
>;

/**
 * 求めた額が合計の上限（1兆円）を超える。
 * 期間の長さや履歴の件数は型で抑えられないので、この 3 つの関数は失敗しうる。
 */
export type ChargeError = { readonly type: "AboveTotalLimit" };

const aboveTotalLimit = (): ChargeError => ({ type: "AboveTotalLimit" });

/** 左から順に足す。どれかが失敗しているか、途中で合計の上限を超えたら失敗する */
const sumAll = (amounts: readonly Result<BoundedYen, unknown>[]): Result<BoundedYen, ChargeError> =>
  amounts
    .reduce<Result<BoundedYen, unknown>>(
      (total, amount) => total.andThen((t) => amount.andThen((a) => Yen.addBounded(t, a))),
      Result.ok(Yen.zero),
    )
    .mapError(aboveTotalLimit);

/**
 * 範囲の中に来る引き落とし日を、古い順に並べる。月の引き落とし日は dayIn(月, 引き落とし日) で、
 * その月にない日は月末日にする（要件 §4 用語）。年払いは更新月の引き落とし日だけを数える。
 */
const chargeDates = (ref: RecurringCostRef, range: DateRange): readonly PlainDate[] => {
  const months = DateRange.months(range);
  const candidates =
    ref.kind === "annual_reserve" ? months.filter((m) => m.month === ref.renewalMonth) : months;
  return candidates
    .map((m) => dayIn(m, ref.chargeDay))
    .filter((date) => DateRange.contains(range, date));
};

const chargeCount = (ref: RecurringCostRef, range: DateRange): number =>
  chargeDates(ref, range).length;

/** 1 回の引き落としの額。年払いは年額で、月割り積立額（行の金額）は使わない */
const amountPerCharge = (source: RecurringCostRef, lineAmount: BoundedYen): BoundedYen => {
  switch (source.kind) {
    case "annual_reserve":
      return source.annualAmount;
    case "fixed":
    case "variable":
    case "occasional":
      return lineAmount;
  }
};

const chargedAmount = (line: ConfirmedCostLine, period: DateRange): Result<BoundedYen, unknown> => {
  if (line.source === "adhoc") {
    // 臨時固定費は、今回の精算の期間中に支払い済みとみなす（要件 §5.3-2・§6）
    return Result.ok(line.amount);
  }
  return Yen.timesBounded(
    amountPerCharge(line.source, line.amount),
    chargeCount(line.source, period),
  );
};

/**
 * 期間中に引き落とされた定期支出（要件 §6）。
 * period は「前回の精算日の翌日〜今回の精算日」（初回はセットアップの日の翌日から）。
 * - 毎月の項目：期間中に来た引き落とし日の回数 × 行の金額
 * - 年払い積立：期間中に来た更新月の引き落とし日の回数 × 年額
 * - 臨時固定費：行の金額
 */
export const chargedCostTotal = (
  lines: readonly ConfirmedCostLine[],
  period: DateRange,
): Result<BoundedYen, ChargeError> => sumAll(lines.map((line) => chargedAmount(line, period)));

/**
 * 引き落とし日を過ぎた定期支出のうち、写した残高に反映されていないかを選ばせる日数。
 * 土日祝が続いて引き落としが後ろへずれる日数（年末年始で 6 日ほど）と、銀行アプリの反映の遅れを見込む。
 */
const REFLECTION_WINDOW_DAYS = 7;

/** 引き落とし日を過ぎたばかりで、写した残高にまだ反映されていないことがある定期支出 */
export type RecentCharge = {
  readonly recurringCostId: RecurringCostId;
  readonly name: NonEmptyText;
  /** 期間中で最後の引き落とし日 */
  readonly chargedOn: PlainDate;
  /** 1 回の引き落としの額。毎月変動の金額が未確定なら null */
  readonly amount: BoundedYen | null;
  /** 利用者が「まだ反映されていない」と選んだか */
  readonly unreflected: boolean;
};

/**
 * 写した残高に反映されているかを選ばせる定期支出。引き落とし日が期間中（前回の精算日の翌日〜今日）に来たもののうち、
 * 最後の引き落とし日が today の 7 日前以降のもの。すでに選ばれているものは、日数が過ぎても外さない
 * （下書きを何日か置いても、写した残高は選んだときのままのため）。0 円の行は引き落としがないので除く。
 */
export const recentCharges = (
  lines: readonly CostLine[],
  period: DateRange,
  today: PlainDate,
  unreflected: readonly RecurringCostId[],
): readonly RecentCharge[] =>
  lines.flatMap((line): readonly RecentCharge[] => {
    // Stryker disable next-line ConditionalExpression,StringLiteral,BlockStatement: 型を絞るための分岐。外しても、臨時固定費には引き落とし日がないので、次の判定で必ず除かれる
    if (line.source === "adhoc") {
      return [];
    }
    const { id } = line.source;
    const chargedOn = chargeDates(line.source, period).at(-1);
    const selected = unreflected.includes(id);
    if (chargedOn === undefined || !(selected || today - chargedOn <= REFLECTION_WINDOW_DAYS)) {
      return [];
    }
    const amount = line.state === "confirmed" ? amountPerCharge(line.source, line.amount) : null;
    return amount === 0
      ? []
      : [{ recurringCostId: id, name: line.name, chargedOn, amount, unreflected: selected }];
  });

/**
 * 引き落とし済みと数えたのに、写した残高にはまだ反映されていない額（要件 §6）。
 * 選ばれた定期支出の、最後の 1 回分を足す。期間中に引き落とし日が来ていない行は、引き落とし済みと数えていないので足さない。
 */
export const unreflectedCostTotal = (
  lines: readonly ConfirmedCostLine[],
  period: DateRange,
  unreflected: readonly RecurringCostId[],
): Result<BoundedYen, ChargeError> =>
  sumAll(
    lines.flatMap((line) => {
      // Stryker disable next-line ConditionalExpression,StringLiteral,BlockStatement: 型を絞るための分岐。外しても、臨時固定費には引き落とし日がないので、次の判定で必ず除かれる
      if (line.source === "adhoc") {
        return [];
      }
      return unreflected.includes(line.source.id) && chargeCount(line.source, period) > 0
        ? [Result.ok(amountPerCharge(line.source, line.amount))]
        : [];
    }),
  );

const pendingAmount = (
  line: ConfirmedCostLine,
  pending: DateRange,
): Result<BoundedYen, unknown> => {
  if (line.source === "adhoc") {
    return Result.ok(Yen.zero);
  }
  switch (line.source.kind) {
    case "annual_reserve":
      // 年払いの備えは、年払いの積立残高で数える
      return Result.ok(Yen.zero);
    case "fixed":
    case "variable":
    case "occasional":
      return Yen.timesBounded(line.amount, chargeCount(line.source, pending));
  }
};

/**
 * まだ引き落とされていない今月の定期支出（要件 §6 メイン口座に必要な額）。
 * 引き落とし日が pending（今回の精算日の翌日〜次の給料日の前日）に来る行の金額の合計。
 * 年払い積立と臨時固定費は含めない。同じ行の引き落とし日が 2 回来たら 2 回分とする（期間中の定期支出と同じ数え方）。
 */
export const pendingCostTotal = (
  lines: readonly ConfirmedCostLine[],
  pending: DateRange,
): Result<BoundedYen, ChargeError> => sumAll(lines.map((line) => pendingAmount(line, pending)));

/**
 * 1 年（366 日）さかのぼれば、更新月の引き落とし日が必ず 1 回は入る。
 * 2 月 29 日をはさむと、連続する更新月の引き落とし日の間が 366 日になるため。
 */
const DAYS_TO_LOOK_BACK = 366;

/** settledOn 以前で直近の、更新月の引き落とし日。暦の下限より前にしか無ければ null */
const lastRenewalCharge = (
  ref: RecurringCostRef & { readonly kind: "annual_reserve" },
  settledOn: PlainDate,
): PlainDate | null => {
  const from = PlainDate.addDays(settledOn, -DAYS_TO_LOOK_BACK).unwrapOr(PlainDate.min);
  const range = { from, to: settledOn };
  const dates = DateRange.months(range)
    .filter((m) => m.month === ref.renewalMonth)
    .map((m) => dayIn(m, ref.chargeDay))
    .filter((d) => d <= settledOn);
  return dates.at(-1) ?? null;
};

const reserveOf = (
  line: ConfirmedCostLine,
  history: ReserveHistory,
  settledOn: PlainDate,
): readonly Result<BoundedYen, unknown>[] => {
  const { source } = line;
  if (source === "adhoc") {
    return [];
  }
  switch (source.kind) {
    case "fixed":
    case "variable":
    case "occasional":
      return [];
    case "annual_reserve":
      return reserveOfAnnual(source, line.amount, history, settledOn);
  }
};

const reserveOfAnnual = (
  source: RecurringCostRef & { readonly kind: "annual_reserve" },
  installment: BoundedYen,
  history: ReserveHistory,
  settledOn: PlainDate,
): readonly Result<BoundedYen, unknown>[] => {
  const renewal = lastRenewalCharge(source, settledOn);
  // 更新月の引き落とし日より後の精算だけを数える。引き落とし日の当日の精算は、引き落とした後とみなす
  const after = (date: PlainDate) => renewal === null || date > renewal;
  const past = (history.get(source.id) ?? [])
    .filter((entry) => after(entry.settledOn))
    .map((entry) => Yen.bounded(entry.amount));
  return after(settledOn) ? [...past, Result.ok(installment)] : past;
};

/**
 * 年払いの積立残高（要件 §6 メイン口座に必要な額）。
 * 今回の精算の年払い積立の項目ごとに、前回の更新月の引き落とし日より後の精算（今回を含む）で
 * 差し引いた月割り積立額を足す。今回の分は、今回の行の金額（上書きした額を含む）を使う。
 */
export const annualReserveBalance = (
  lines: readonly ConfirmedCostLine[],
  history: ReserveHistory,
  settledOn: PlainDate,
): Result<BoundedYen, ChargeError> =>
  sumAll(lines.flatMap((line) => reserveOf(line, history, settledOn)));
