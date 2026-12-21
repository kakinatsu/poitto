import type { Result } from "better-result";
import { DateRange } from "../../domain/calendar/date-range";
import { type DayOfMonth, OffsetDays, settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import { weekdaysBetween } from "../../domain/calendar/weekday";
import type { CalendarOutOfRange } from "../dashboard/get-dashboard";
import type { Clock } from "../ports";

export type FirstCycleDeps = { readonly clock: Clock };

/** 今セットアップしたときの初回サイクル。開始日は今日、終わりは次回精算目安日の前日 */
export type FirstCycle = {
  readonly today: PlainDate;
  readonly settlementTargetDate: PlainDate;
  /** 今日から次回精算目安日の前日までの日数。目安日は今日より後の給料日に N（0 以上）を足した日なので、1 以上 */
  readonly days: number;
  /** 同じ期間の平日の数。setUp が昼ごはんの枠の初回の額を決めるときと同じ数え方 */
  readonly weekdays: number;
};

/**
 * GET /api/setup/first-cycle（要件 §5.9、domain-design §7.1）。
 * 初回セットアップ 5 問目の日割りの初期値に使う。setUp（initialSetup）と同じく、
 * 今日の JST の日付と、給料日・N の初期値から目安日を求める。セットアップの前後を問わず読める
 */
export const getFirstCycle = (
  deps: FirstCycleDeps,
  payday: DayOfMonth,
): Result<FirstCycle, CalendarOutOfRange> => {
  const today = PlainDate.fromInstant(deps.clock.now());
  return settlementTargetDate(today, payday, OffsetDays.initial)
    .mapError((): CalendarOutOfRange => ({ type: "CalendarOutOfRange" }))
    .map((target) => ({
      today,
      settlementTargetDate: target,
      days: PlainDate.daysBetween(today, target),
      weekdays: weekdaysBetween(DateRange.fromUntil(today, target)),
    }));
};
