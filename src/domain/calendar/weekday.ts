import type { DateRange } from "./date-range";
import { HOLIDAYS } from "./holidays";
import { PlainDate } from "./plain-date";

/** 祝日の表を PlainDate にする。実在しない日付は除く（表の誤りはテストで見つける） */
export const holidayDates = (
  table: readonly (readonly [number, number, number])[],
): readonly PlainDate[] =>
  table.flatMap(([year, month, day]) =>
    PlainDate.of(year, month, day).match({
      ok: (date): readonly PlainDate[] => [date],
      err: (): readonly PlainDate[] => [],
    }),
  );

const holidays: readonly PlainDate[] = holidayDates(HOLIDAYS);
const holidaySet: ReadonlySet<PlainDate> = new Set(holidays);

const isMondayToFriday = (d: PlainDate): boolean => PlainDate.dayOfWeek(d) <= 5;

/** 平日：月曜〜金曜のうち、国民の祝日・振替休日を除いた日（要件 §6） */
export const isWeekday = (d: PlainDate): boolean => isMondayToFriday(d) && !holidaySet.has(d);

/**
 * 範囲の中の平日の数（要件 §6 平日型の枠のサイクルの額）。
 * 1 日ずつ数えず、月〜金の数から、月〜金に当たる祝日の数を引く。範囲が長くても速く数えるため。
 */
export const weekdaysBetween = (range: DateRange): number => {
  if (range.from > range.to) {
    return 0;
  }
  const days = PlainDate.daysBetween(range.from, range.to) + 1;
  const firstDayOfWeek = PlainDate.dayOfWeek(range.from);
  // 7 日ごとに月〜金は 5 日。余りの日は、曜日を 1 日ずつ進めて数える
  const restWeekdays = Array.from(
    { length: days % 7 },
    (_, i) => ((firstDayOfWeek - 1 + i) % 7) + 1,
  ).filter((dayOfWeek) => dayOfWeek <= 5).length;
  const holidaysOnWeekdays = holidays.filter(
    (h) => range.from <= h && h <= range.to && isMondayToFriday(h),
  ).length;
  return Math.floor(days / 7) * 5 + restWeekdays - holidaysOnWeekdays;
};
