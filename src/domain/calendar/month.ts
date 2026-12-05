import { Result } from "better-result";
import { PlainDate } from "./plain-date";

/** 月（1〜12）。年払いの更新月に使う（domain-design §2） */
export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

declare const plainMonthBrand: unique symbol;

/**
 * 年と月の組。給料月の判定に使う（domain-design §2）。
 * 範囲は PlainDate と同じ 1900 年 1 月〜9999 年 12 月。作る関数はすべて、この範囲の外なら失敗する。
 */
export type PlainMonth = { readonly year: number; readonly month: Month } & {
  readonly [plainMonthBrand]: true;
};

export type MonthError = { readonly type: "InvalidMonth"; readonly value: number };
export type PlainMonthError = { readonly type: "OutOfRange" };

const MIN_YEAR = 1900;
const MAX_YEAR = 9999;

const isMonth = (n: number): n is Month => Number.isInteger(n) && n >= 1 && n <= 12;

export const Month = {
  of: (n: number): Result<Month, MonthError> =>
    isMonth(n) ? Result.ok(n) : Result.err({ type: "InvalidMonth", value: n }),
};

const plainMonth = (year: number, month: Month): Result<PlainMonth, PlainMonthError> =>
  Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR
    ? Result.ok({ year, month } as PlainMonth)
    : Result.err({ type: "OutOfRange" });

export const PlainMonth = {
  /** 年と月から作る。年は 1900〜9999 の整数 */
  from: plainMonth,

  /** 日付が属する月。PlainDate の範囲は PlainMonth の範囲と同じなので、失敗しない */
  of: (date: PlainDate): PlainMonth =>
    ({ year: PlainDate.year(date), month: PlainDate.month(date) as Month }) as PlainMonth,

  /** 前の月 */
  previous: (m: PlainMonth): Result<PlainMonth, PlainMonthError> =>
    m.month === 1 ? plainMonth(m.year - 1, 12) : plainMonth(m.year, (m.month - 1) as Month),

  /** 次の月 */
  next: (m: PlainMonth): Result<PlainMonth, PlainMonthError> =>
    m.month === 12 ? plainMonth(m.year + 1, 1) : plainMonth(m.year, (m.month + 1) as Month),
};
