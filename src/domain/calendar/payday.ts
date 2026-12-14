import { Result } from "better-result";
import { type PlainMonth, type PlainMonthError, PlainMonth as PlainMonthOps } from "./month";
import { PlainDate, type PlainDateError } from "./plain-date";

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
  /** 初回セットアップで入れる既定値（要件 §5.9：給料日から精算目安日までの日数は 3 日） */
  initial: 3 as OffsetDays,
};

/**
 * その月の day 日の実日付。その月にない日（31 日など）は月末日にする。
 * 給料日と引き落とし日の両方に使う（要件 §4 用語・§5.4、schema §3.1.1）。
 */
export const dayIn = (month: PlainMonth, day: DayOfMonth): PlainDate => {
  const clamped = Math.min(day, PlainDate.daysInMonth(month));
  // その月の中の日なので、PlainMonth の範囲（＝ PlainDate の範囲）から出ない
  return (PlainDate.firstDayOfMonth(month) + (clamped - 1)) as PlainDate;
};

/** その月の給料日の実日付（dayIn と同じ。呼び出し側の入れ替えまで、この名前も残す） */
export const paydayIn = dayIn;

/**
 * 給料月：date 以前で直近の給料日が属する月（要件 §4 用語、schema §3.1.1）。
 * 例：給料日 25 日で 1 月 2 日なら 12 月。
 * 1900 年 1 月の給料日より前の日付では、前の月が範囲の外になるので失敗する。
 */
export const payMonth = (
  date: PlainDate,
  payday: DayOfMonth,
): Result<PlainMonth, PlainMonthError> => {
  const month = PlainMonthOps.of(date);
  return paydayIn(month, payday) <= date ? Result.ok(month) : PlainMonthOps.previous(month);
};

/**
 * date より後で最初に来る給料日。当月の給料日が date より後ならそれ、そうでなければ翌月の給料日。
 * 給料月（前月になりうる）を経由しないので、1900 年 1 月でも求められる。
 * 9999 年 12 月の給料日以後の日付では、翌月が範囲の外なので失敗する。
 */
export const nextPaydayAfter = (
  date: PlainDate,
  payday: DayOfMonth,
): Result<PlainDate, PlainMonthError> => {
  const month = PlainMonthOps.of(date);
  const thisMonth = paydayIn(month, payday);
  return thisMonth > date
    ? Result.ok(thisMonth)
    : PlainMonthOps.next(month).map((next) => paydayIn(next, payday));
};

/** サイクル開始日の翌日から今日までに給料日がない（要件 §5.3）。 */
export const samePayPeriod = (start: PlainDate, today: PlainDate, payday: DayOfMonth): boolean => {
  const next = nextPaydayAfter(start, payday);
  // 9999 年 12 月の最終給料日以降も、範囲内の今日までには次の給料日が来ない。
  return next.isErr() || next.value > today;
};

/**
 * 精算目安日：サイクルの開始日より後で最初に来る給料日に、N 日を足した日（要件 §5.4、schema §3.1.1）。
 * 例：給料日 25 日・N=3 で 12 月 27 日に精算を終えたら、次の目安日は 1 月 28 日。
 */
export const settlementTargetDate = (
  cycleStart: PlainDate,
  payday: DayOfMonth,
  offset: OffsetDays,
): Result<PlainDate, PlainMonthError | PlainDateError> =>
  nextPaydayAfter(cycleStart, payday).andThen((first) => PlainDate.addDays(first, offset));
