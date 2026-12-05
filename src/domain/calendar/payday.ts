import { Result } from "better-result";
import { type PlainMonth, PlainMonth as PlainMonthOps } from "./month";
import { PlainDate } from "./plain-date";

declare const dayOfMonthBrand: unique symbol;
declare const offsetDaysBrand: unique symbol;

/** 毎月の日（1〜31）。給料日に使う（domain-design §2） */
export type DayOfMonth = number & { readonly [dayOfMonthBrand]: true };
/** 給料日から精算目安日までの日数 N（0〜27）（要件 §5.4） */
export type OffsetDays = number & { readonly [offsetDaysBrand]: true };

export type DayOfMonthError = { readonly type: "InvalidDayOfMonth"; readonly value: number };
export type OffsetDaysError = { readonly type: "InvalidOffsetDays"; readonly value: number };

export const DayOfMonth = {
  of: (n: number): Result<DayOfMonth, DayOfMonthError> =>
    Number.isInteger(n) && n >= 1 && n <= 31
      ? Result.ok(n as DayOfMonth)
      : Result.err({ type: "InvalidDayOfMonth", value: n }),
};

export const OffsetDays = {
  /**
   * 上限 27 は、給料日の間隔が最短 28 日であることから決まる。
   * この範囲なら、精算目安日が次の給料日を追い越さない（schema §3.1.1）。
   */
  of: (n: number): Result<OffsetDays, OffsetDaysError> =>
    Number.isInteger(n) && n >= 0 && n <= 27
      ? Result.ok((n + 0) as OffsetDays)
      : Result.err({ type: "InvalidOffsetDays", value: n }),
};

/** その月の給料日の実日付。その月にない日（31 日など）は月末日にする（要件 §5.4、schema §3.1.1） */
export const paydayIn = (month: PlainMonth, payday: DayOfMonth): PlainDate => {
  const day = Math.min(payday, PlainDate.daysInMonth(month.year, month.month));
  return PlainDate.addDays(PlainDate.firstDayOfMonth(month.year, month.month), day - 1);
};

/**
 * 給料月：date 以前で直近の給料日が属する月（要件 §4 用語、schema §3.1.1）。
 * 例：給料日 25 日で 1 月 2 日なら 12 月。
 */
export const payMonth = (date: PlainDate, payday: DayOfMonth): PlainMonth => {
  const month = PlainMonthOps.of(date);
  return paydayIn(month, payday) <= date ? month : PlainMonthOps.previous(month);
};

/** date より後で最初に来る給料日 */
export const nextPaydayAfter = (date: PlainDate, payday: DayOfMonth): PlainDate =>
  paydayIn(PlainMonthOps.next(payMonth(date, payday)), payday);

/**
 * 精算目安日：サイクルの開始日より後で最初に来る給料日に、N 日を足した日（要件 §5.4、schema §3.1.1）。
 * 例：給料日 25 日・N=3 で 12 月 27 日に精算を終えたら、次の目安日は 1 月 28 日。
 */
export const settlementTargetDate = (
  cycleStart: PlainDate,
  payday: DayOfMonth,
  offset: OffsetDays,
): PlainDate => PlainDate.addDays(nextPaydayAfter(cycleStart, payday), offset);
