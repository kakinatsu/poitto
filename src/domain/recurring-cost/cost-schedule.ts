import { type Month, PlainMonth, Year } from "../calendar/month";
import { type DayOfMonth, dayIn } from "../calendar/payday";
import type { PlainDate } from "../calendar/plain-date";
import type { DateRange } from "../calendar/weekday";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type NonNegativeCalcYen, Yen } from "../money/yen";
import type { ConfirmedCostLine } from "./recurring-cost-line";

export type ReserveHistoryEntry = {
  readonly settledOn: PlainDate;
  readonly amount: BoundedYen;
};

/** 過去の完了済み精算で、年払いの項目ごとに差し引いた額と、その精算日（domain-design §3.3） */
export type ReserveHistory = ReadonlyMap<RecurringCostId, readonly ReserveHistoryEntry[]>;

/** 月ごとの引き落とし日 day が、range（両端含む）の中に何回あるかを数える */
const countDayInRange = (range: DateRange, day: DayOfMonth): number => {
  if (range.from > range.to) {
    return 0;
  }
  const startMonth = PlainMonth.of(range.from);
  const endMonth = PlainMonth.of(range.to);
  const inStartMonth = dayIn(startMonth, day) >= range.from;
  const inEndMonth = dayIn(endMonth, day) <= range.to;
  const monthSpan = (endMonth.year - startMonth.year) * 12 + (endMonth.month - startMonth.month);
  const middleMonths = monthSpan - 1;
  return (inStartMonth ? 1 : 0) + middleMonths + (inEndMonth ? 1 : 0);
};

/** 年払いの更新月・引き落とし日が、range（両端含む）の中に何回あるかを数える */
const countAnnualRenewalInRange = (
  range: DateRange,
  renewalMonth: Month,
  day: DayOfMonth,
): number => {
  if (range.from > range.to) {
    return 0;
  }
  const startYear = PlainMonth.of(range.from).year;
  const endYear = PlainMonth.of(range.to).year;
  const inStartYear = dayIn({ year: startYear, month: renewalMonth }, day) >= range.from;
  const inEndYear = dayIn({ year: endYear, month: renewalMonth }, day) <= range.to;
  const middleYears = endYear - startYear - 1;
  return (inStartYear ? 1 : 0) + middleYears + (inEndYear ? 1 : 0);
};

const chargedAmountForLine = (line: ConfirmedCostLine, period: DateRange): NonNegativeCalcYen => {
  if (line.source === "adhoc") {
    return line.amount;
  }
  switch (line.source.kind) {
    case "fixed":
    case "variable":
    case "occasional":
      return Yen.mulCount(line.amount, countDayInRange(period, line.source.chargeDay));
    case "annual_reserve":
      return Yen.mulCount(
        line.source.annualAmount,
        countAnnualRenewalInRange(period, line.source.renewalMonth, line.source.chargeDay),
      );
  }
};

/**
 * 期間中に引き落とされた定期支出（要件 §6、domain-design §3.3）。
 * - fixed・variable・occasional：期間中に来た引き落とし日の回数 × 行の金額
 * - annual_reserve：期間中に更新月の引き落とし日が来た回数 × 年額
 * - adhoc：行の金額（期間中に支払い済みとみなす）
 */
export const chargedCostTotal = (
  lines: readonly ConfirmedCostLine[],
  period: DateRange,
): NonNegativeCalcYen => Yen.sumCalc(lines.map((line) => chargedAmountForLine(line, period)));

const pendingAmountForLine = (line: ConfirmedCostLine, pending: DateRange): NonNegativeCalcYen => {
  if (line.source === "adhoc") {
    return Yen.zero;
  }
  switch (line.source.kind) {
    case "fixed":
    case "variable":
    case "occasional":
      return countDayInRange(pending, line.source.chargeDay) > 0 ? line.amount : Yen.zero;
    case "annual_reserve":
      return Yen.zero;
  }
};

/**
 * まだ引き落とされていない今月の定期支出（要件 §6、domain-design §3.3）。
 * 引き落とし日が pending に来る行の金額の合計。annual_reserve と adhoc は含めない。
 */
export const pendingCostTotal = (
  lines: readonly ConfirmedCostLine[],
  pending: DateRange,
): NonNegativeCalcYen => Yen.sumCalc(lines.map((line) => pendingAmountForLine(line, pending)));

const lastRenewalOnOrBefore = (
  settledOn: PlainDate,
  renewalMonth: Month,
  chargeDay: DayOfMonth,
): PlainDate | null => {
  const year = PlainMonth.of(settledOn).year;
  const thisYear = dayIn({ year, month: renewalMonth }, chargeDay);
  if (thisYear <= settledOn) {
    return thisYear;
  }
  return Year.of(year - 1)
    .map((prevYear) => dayIn({ year: prevYear, month: renewalMonth }, chargeDay))
    .unwrapOr(null);
};

const reserveBalanceForLine = (
  line: ConfirmedCostLine,
  history: ReserveHistory,
  settledOn: PlainDate,
): NonNegativeCalcYen => {
  if (line.source === "adhoc") {
    return Yen.zero;
  }
  switch (line.source.kind) {
    case "fixed":
    case "variable":
    case "occasional":
      return Yen.zero;
    case "annual_reserve": {
      const lastRenewal = lastRenewalOnOrBefore(
        settledOn,
        line.source.renewalMonth,
        line.source.chargeDay,
      );
      const past = history.get(line.source.id) ?? [];
      // 更新月の引き落とし日当日 R の精算では R の一括引き落としが charged で消化済みのため、
      // R 当日以降（>= R）に差し引いた月割り積立額を次の更新に向けた積立残高として合算する。
      const pastTotal = past
        .filter((entry) => lastRenewal === null || entry.settledOn >= lastRenewal)
        .map((entry) => entry.amount);
      return Yen.sumCalc([...pastTotal, line.amount]);
    }
  }
};

/**
 * 年払いの積立残高（要件 §6、domain-design §3.3）。
 * 項目ごとに、前回の更新月の引き落とし日以降の精算（今回を含む）で差し引いた月割り積立額を足す。
 */
export const annualReserveBalance = (
  lines: readonly ConfirmedCostLine[],
  history: ReserveHistory,
  settledOn: PlainDate,
): NonNegativeCalcYen =>
  Yen.sumCalc(lines.map((line) => reserveBalanceForLine(line, history, settledOn)));
