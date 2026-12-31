import { Result } from "better-result";
import { PlainDate } from "./plain-date";

/** 月（1〜12）。年払いの更新月に使う（domain-design §2） */
export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

declare const yearBrand: unique symbol;
declare const intervalMonthsBrand: unique symbol;

/** 年。1900〜9999 の整数（PlainDate の範囲の年）。作れるのは Year.of と PlainDate からの変換だけ */
export type Year = number & { readonly [yearBrand]: true };

/** まとめ払い積立の間隔（か月）。2〜60 の整数（毎月は毎月定額／毎月変動を使うため 2 以上） */
export type IntervalMonths = number & { readonly [intervalMonthsBrand]: true };

/**
 * 年と月の組。給料月やまとめ払い積立の基準月に使う（domain-design §2）。
 * 範囲は PlainDate と同じ 1900 年 1 月〜9999 年 12 月。年も月も検証済みの型なので、
 * スプレッドで年や月だけを書き換えても、範囲の外の組は作れない（m.year + 1 は Year ではない）。
 */
export type PlainMonth = { readonly year: Year; readonly month: Month };

export type MonthError = { readonly type: "InvalidMonth"; readonly value: number };
export type IntervalMonthsError = {
  readonly type: "InvalidIntervalMonths";
  readonly value: number;
};
export type PlainMonthError = { readonly type: "OutOfRange" };

const MIN_YEAR = 1900;
const MAX_YEAR = 9999;
const MIN_INTERVAL_MONTHS = 2;
const MAX_INTERVAL_MONTHS = 60;

const isMonth = (n: number): n is Month => Number.isInteger(n) && n >= 1 && n <= 12;

export const Month = {
  of: (n: number): Result<Month, MonthError> =>
    isMonth(n) ? Result.ok(n) : Result.err({ type: "InvalidMonth", value: n }),
};

export const IntervalMonths = {
  min: MIN_INTERVAL_MONTHS,
  max: MAX_INTERVAL_MONTHS,
  annual: 12 as IntervalMonths,
  of: (n: number): Result<IntervalMonths, IntervalMonthsError> =>
    Number.isInteger(n) && n >= MIN_INTERVAL_MONTHS && n <= MAX_INTERVAL_MONTHS
      ? Result.ok(n as IntervalMonths)
      : Result.err({ type: "InvalidIntervalMonths", value: n }),
  /** 12 の約数（2・3・4・6・12）なら、年を持たずに月だけで引き落とし月が決まる */
  dividesYear: (n: IntervalMonths): boolean => 12 % n === 0,
};

const yearOf = (n: number): Result<Year, PlainMonthError> =>
  Number.isInteger(n) && n >= MIN_YEAR && n <= MAX_YEAR
    ? Result.ok(n as Year)
    : Result.err({ type: "OutOfRange" });

export const Year = { of: yearOf };

const plainMonth = (year: number, month: Month): Result<PlainMonth, PlainMonthError> =>
  yearOf(year).map((y) => ({ year: y, month }));

const monthIndex = (m: PlainMonth): number => m.year * 12 + (m.month - 1);

export const PlainMonth = {
  /** 年と月から作る。年は 1900〜9999 の整数 */
  from: plainMonth,

  /** 日付が属する月。PlainDate の範囲は PlainMonth の範囲と同じなので、失敗しない */
  of: (date: PlainDate): PlainMonth => ({
    year: PlainDate.year(date) as Year,
    month: PlainDate.month(date) as Month,
  }),

  /** 前の月 */
  previous: (m: PlainMonth): Result<PlainMonth, PlainMonthError> =>
    m.month === 1 ? plainMonth(m.year - 1, 12) : plainMonth(m.year, (m.month - 1) as Month),

  /** 次の月 */
  next: (m: PlainMonth): Result<PlainMonth, PlainMonthError> =>
    m.month === 12 ? plainMonth(m.year + 1, 1) : plainMonth(m.year, (m.month + 1) as Month),

  /** b が a の何か月後か（b が前なら負） */
  monthsBetween: (a: PlainMonth, b: PlainMonth): number => monthIndex(b) - monthIndex(a),

  /** m に months か月を足す。整数でない値と範囲外（1900-01〜9999-12）は失敗する */
  addMonths: (m: PlainMonth, months: number): Result<PlainMonth, PlainMonthError> => {
    if (!Number.isSafeInteger(months)) {
      return Result.err({ type: "OutOfRange" });
    }
    const index = monthIndex(m) + months;
    // yearOf が 1900〜9999 の整数を確かめるため、成功時は index >= 22800 で (index % 12) + 1 は 1〜12
    return yearOf(Math.floor(index / 12)).map((y) => ({
      year: y,
      month: ((index % 12) + 1) as Month,
    }));
  },
};
