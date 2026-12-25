import { type Month, type PlainMonth, PlainMonth as PlainMonthOps, type Year } from "./month";
import { PlainDate } from "./plain-date";

/** 開始日と終了日を両端に含む日付の範囲。開始日が終了日より後なら空（domain-design §3.3） */
export type DateRange = { readonly from: PlainDate; readonly to: PlainDate };

/** 空の範囲。開始日を終了日より後にして表す */
const EMPTY: DateRange = { from: PlainDate.max, to: PlainDate.min };

const monthIndex = (m: PlainMonth): number => m.year * 12 + (m.month - 1);

// PlainDate の範囲の中の月の番号から作るので、年は 1900〜9999、月は 1〜12 に収まる
const monthOfIndex = (index: number): PlainMonth => ({
  year: Math.floor(index / 12) as Year,
  month: ((index % 12) + 1) as Month,
});

export const DateRange = {
  empty: EMPTY,

  /** start から、before の前日まで。予算の枠の日数を数える期間（要件 §6：開始日〜目安日の前日） */
  fromUntil: (start: PlainDate, before: PlainDate): DateRange =>
    // before が start より後なので、before の前日は start 以上で、範囲の外に出ない
    before > start ? { from: start, to: (before - 1) as PlainDate } : EMPTY,

  /** after の翌日から end まで。期間中に引き落とされた定期支出の期間（要件 §6：前回の精算日の翌日〜今回の精算日） */
  afterThrough: (after: PlainDate, end: PlainDate): DateRange =>
    end > after ? { from: (after + 1) as PlainDate, to: end } : EMPTY,

  /** after の翌日から、before の前日まで（要件 §6：今回の精算日の翌日〜次の給料日の前日） */
  between: (after: PlainDate, before: PlainDate): DateRange =>
    before - after >= 2 ? { from: (after + 1) as PlainDate, to: (before - 1) as PlainDate } : EMPTY,

  contains: (range: DateRange, date: PlainDate): boolean => range.from <= date && date <= range.to,

  /** 範囲の日を、古い順に並べる。空の範囲なら空 */
  days: (range: DateRange): readonly PlainDate[] =>
    // どの日も from 以上 to 以下なので、PlainDate の範囲の外に出ない。Array.from は負の長さを 0 とみなす
    Array.from({ length: range.to - range.from + 1 }, (_, i) => (range.from + i) as PlainDate),

  /** 範囲の日が属する月を、古い順に並べる。空の範囲なら空 */
  months: (range: DateRange): readonly PlainMonth[] => {
    if (range.from > range.to) {
      return [];
    }
    const first = monthIndex(PlainMonthOps.of(range.from));
    const last = monthIndex(PlainMonthOps.of(range.to));
    return Array.from({ length: last - first + 1 }, (_, i) => monthOfIndex(first + i));
  },
};
