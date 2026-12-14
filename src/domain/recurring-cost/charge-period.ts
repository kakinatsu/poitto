import type { DateRange } from "../calendar/holidays";
import { type Month, PlainMonth } from "../calendar/month";
import { type DayOfMonth, dayIn } from "../calendar/payday";
import type { PlainDate } from "../calendar/plain-date";
import type { RecurringCostId } from "../ids";
import type { NonNegativeYen, PositiveBoundedYen, Yen } from "../money/yen";
import type { ConfirmedCostLine as LegacyConfirmed, UnconfirmedCostLine } from "./cost-line";
import type { CostGroup } from "./recurring-cost";

type Ref = {
  readonly id: RecurringCostId;
  readonly costGroup: CostGroup;
  readonly chargeDay: DayOfMonth;
};
export type RecurringCostRef = Ref &
  (
    | { readonly kind: "fixed" | "variable" | "occasional" }
    | {
        readonly kind: "annual_reserve";
        readonly renewalMonth: Month;
        readonly annualAmount: PositiveBoundedYen;
      }
  );
export type ConfirmedCostLine = Omit<LegacyConfirmed, "source"> & {
  readonly source: RecurringCostRef | "adhoc";
};
export type CostLine =
  | ConfirmedCostLine
  | (Omit<UnconfirmedCostLine, "source"> & {
      readonly source: Ref & { readonly kind: "variable" };
    });
export type ReserveHistory = ReadonlyMap<
  RecurringCostId,
  readonly { readonly settledOn: PlainDate; readonly amount: NonNegativeYen }[]
>;

// 暦の下限より前を原点とする通算回数。両端の差で、月末補正を含む区間の回数を求める。
const countThrough = (ref: RecurringCostRef, date: PlainDate, inclusive: boolean): number => {
  const month = PlainMonth.of(date);
  const annual = ref.kind === "annual_reserve";
  const charge = dayIn(annual ? { ...month, month: ref.renewalMonth } : month, ref.chargeDay);
  const periods = annual ? month.year : month.year * 12 + month.month;
  return periods + Number(inclusive ? charge <= date : charge < date);
};
const count = (ref: RecurringCostRef, { from, to }: DateRange): number =>
  from > to ? 0 : countThrough(ref, to, true) - countThrough(ref, from, false);
export const chargedCostTotal = (lines: readonly ConfirmedCostLine[], range: DateRange): Yen =>
  lines.reduce(
    (sum, { source, amount }) =>
      sum +
      (source === "adhoc"
        ? amount
        : count(source, range) * (source.kind === "annual_reserve" ? source.annualAmount : amount)),
    0,
  ) as Yen;
export const pendingCostTotal = (lines: readonly ConfirmedCostLine[], range: DateRange): Yen =>
  lines.reduce(
    (sum, { source, amount }) =>
      sum +
      (source !== "adhoc" && source.kind !== "annual_reserve" && count(source, range) > 0
        ? amount
        : 0),
    0,
  ) as Yen;
export const annualReserveBalance = (
  lines: readonly ConfirmedCostLine[],
  history: ReserveHistory,
  settledOn: PlainDate,
): Yen =>
  lines.reduce((sum, { source, amount }) => {
    if (source === "adhoc" || source.kind !== "annual_reserve") return sum;
    const charge = dayIn(
      { ...PlainMonth.of(settledOn), month: source.renewalMonth },
      source.chargeDay,
    );
    if (charge === settledOn) return sum;
    const renewal = countThrough(source, settledOn, true);
    const afterRenewal = (date: PlainDate) =>
      date <= settledOn && countThrough(source, date, false) === renewal;
    return (
      sum +
      amount +
      (history.get(source.id) ?? []).reduce(
        (prior, row) => prior + (afterRenewal(row.settledOn) ? row.amount : 0),
        0,
      )
    );
  }, 0) as Yen;
