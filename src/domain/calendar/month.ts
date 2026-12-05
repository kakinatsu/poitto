import { Result } from "better-result";
import { PlainDate } from "./plain-date";

/** 月（1〜12）。年払いの更新月に使う（domain-design §2） */
export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

/** 年と月の組。給料月の判定に使う（domain-design §2） */
export type PlainMonth = { readonly year: number; readonly month: Month };

export type MonthError = { readonly type: "InvalidMonth"; readonly value: number };

const isMonth = (n: number): n is Month => Number.isInteger(n) && n >= 1 && n <= 12;

export const Month = {
  of: (n: number): Result<Month, MonthError> =>
    isMonth(n) ? Result.ok(n) : Result.err({ type: "InvalidMonth", value: n }),
};

export const PlainMonth = {
  of: (date: PlainDate): PlainMonth => ({
    year: PlainDate.year(date),
    month: PlainDate.month(date) as Month,
  }),

  /** 前の月 */
  previous: (m: PlainMonth): PlainMonth =>
    m.month === 1
      ? { year: m.year - 1, month: 12 }
      : { year: m.year, month: (m.month - 1) as Month },

  /** 次の月 */
  next: (m: PlainMonth): PlainMonth =>
    m.month === 12
      ? { year: m.year + 1, month: 1 }
      : { year: m.year, month: (m.month + 1) as Month },
};
