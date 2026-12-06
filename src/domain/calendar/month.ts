import { Result } from "better-result";
import { PlainDate } from "./plain-date";

/** 月（1〜12）。年払いの更新月に使う（domain-design §2） */
export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

declare const yearBrand: unique symbol;

/** 年。1900〜9999 の整数（PlainDate の範囲の年）。作れるのは Year.of と PlainDate からの変換だけ */
export type Year = number & { readonly [yearBrand]: true };

/**
 * 年と月の組。給料月の判定に使う（domain-design §2）。
 * 範囲は PlainDate と同じ 1900 年 1 月〜9999 年 12 月。年も月も検証済みの型なので、
 * スプレッドで年や月だけを書き換えても、範囲の外の組は作れない（m.year + 1 は Year ではない）。
 */
export type PlainMonth = { readonly year: Year; readonly month: Month };

export type MonthError = { readonly type: "InvalidMonth"; readonly value: number };
export type PlainMonthError = { readonly type: "OutOfRange" };

const MIN_YEAR = 1900;
const MAX_YEAR = 9999;

const isMonth = (n: number): n is Month => Number.isInteger(n) && n >= 1 && n <= 12;

export const Month = {
  of: (n: number): Result<Month, MonthError> =>
    isMonth(n) ? Result.ok(n) : Result.err({ type: "InvalidMonth", value: n }),
};

const yearOf = (n: number): Result<Year, PlainMonthError> =>
  Number.isInteger(n) && n >= MIN_YEAR && n <= MAX_YEAR
    ? Result.ok(n as Year)
    : Result.err({ type: "OutOfRange" });

export const Year = { of: yearOf };

const plainMonth = (year: number, month: Month): Result<PlainMonth, PlainMonthError> =>
  yearOf(year).map((y) => ({ year: y, month }));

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
};
