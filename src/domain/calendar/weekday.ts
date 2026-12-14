import { isHoliday, WEEKDAY_HOLIDAYS } from "./holidays";
import { type DayCount, PlainDate } from "./plain-date";

/** 開始日と終了日を両端に含む日付の範囲。from > to のときは空（domain-design §3.3） */
export type DateRange = { readonly from: PlainDate; readonly to: PlainDate };

const EMPTY_RANGE: DateRange = { from: PlainDate.max, to: PlainDate.min };

/** start〜endExclusive の前日。start >= endExclusive なら空 */
export const dateRangeBefore = (start: PlainDate, endExclusive: PlainDate): DateRange =>
  start < endExclusive ? { from: start, to: (endExclusive - 1) as PlainDate } : EMPTY_RANGE;

/** afterExclusive の翌日〜to。afterExclusive >= to なら空 */
export const dateRangeAfter = (afterExclusive: PlainDate, to: PlainDate): DateRange =>
  afterExclusive < to ? { from: (afterExclusive + 1) as PlainDate, to } : EMPTY_RANGE;

/** afterExclusive の翌日〜beforeExclusive の前日。間が 1 日もなければ空 */
export const dateRangeBetweenExclusive = (
  afterExclusive: PlainDate,
  beforeExclusive: PlainDate,
): DateRange =>
  afterExclusive + 1 < beforeExclusive
    ? { from: (afterExclusive + 1) as PlainDate, to: (beforeExclusive - 1) as PlainDate }
    : EMPTY_RANGE;

/** 月曜〜金曜のうち、国民の祝日・振替休日を除いた日か（要件 §6 平日） */
export const isWeekday = (d: PlainDate): boolean => PlainDate.dayOfWeek(d) <= 5 && !isHoliday(d);

/** range に含まれる平日の日数（両端を含む。domain-design §4.1） */
export const weekdaysBetween = (range: DateRange): number => {
  if (range.from > range.to) {
    return 0;
  }
  const totalDays = PlainDate.daysBetween(range.from, range.to) + 1;
  const fullWeeks = Math.floor(totalDays / 7);
  const rem = totalDays % 7;
  const startDow = PlainDate.dayOfWeek(range.from);
  const extraWeekdays = Array.from({ length: rem }, (_, i) => ((startDow - 1 + i) % 7) + 1).filter(
    (dow) => dow <= 5,
  ).length;
  const holidaysInRange = WEEKDAY_HOLIDAYS.filter(
    (holiday) => holiday >= range.from && holiday <= range.to,
  ).length;
  return fullWeeks * 5 + extraWeekdays - holidaysInRange;
};

export type WeekCycleDays =
  | { readonly kind: "reached" }
  | { readonly kind: "ahead"; readonly daysInWeek: DayCount; readonly remainingDays: DayCount };

/**
 * 週初めから目安日の前日までの残り日数と、そのうち今週（日曜まで）に入る日数。
 * 期間型の「今週の枠」の計算に使う（domain-design §3.6）。
 */
export const weekCycleDays = (weekStart: PlainDate, target: PlainDate): WeekCycleDays => {
  const until = PlainDate.daysUntil(weekStart, target);
  switch (until.kind) {
    case "reached":
      return { kind: "reached" };
    case "ahead": {
      const daysUntilSunday = 8 - PlainDate.dayOfWeek(weekStart);
      const daysInWeek = Math.min(daysUntilSunday, until.days) as DayCount;
      return { kind: "ahead", daysInWeek, remainingDays: until.days };
    }
  }
};

/** 2 つの日付のうち遅い方を返す */
export const maxDate = (a: PlainDate, b: PlainDate): PlainDate => Math.max(a, b) as PlainDate;
