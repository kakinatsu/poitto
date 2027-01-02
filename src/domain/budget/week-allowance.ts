import { type DayCount, PlainDate } from "../calendar/plain-date";
import { type BoundedYen, type LinearYen, Yen } from "../money/yen";

/**
 * 期間型の枠の今週の枠（要件 §6 予算の枠とダッシュボード）。
 * - 目安日が週初め以前（目安日を過ぎた週）：週初めのサイクルの残り
 * - それ以外：floor(週初めのサイクルの残り × 今週のサイクル内日数 ÷ 週初めからのサイクルの残り日数)
 *   - 今週のサイクル内日数：週初め〜min(日曜日, 目安日の前日)
 *   - 週初めからのサイクルの残り日数：週初め〜目安日の前日
 * 今週のサイクル内日数は、週初めから日曜日までの日数と、残り日数の小さい方なので、
 * Yen.floorShare が part を whole で切り詰めることで求まる。
 */
export const weekAllowance = (
  remainingAtWeekStart: LinearYen,
  weekStart: PlainDate,
  target: PlainDate,
): LinearYen => {
  const daysLeft = PlainDate.daysUntil(weekStart, target);
  switch (daysLeft.kind) {
    case "reached":
      return remainingAtWeekStart;
    case "ahead":
      return Yen.floorShare(
        remainingAtWeekStart,
        PlainDate.daysThroughSunday(weekStart),
        daysLeft.days,
      );
  }
};

/**
 * 今週の枠の増減 ＝ 今週の枠 − 均等に割った今週の枠（Issue #203）。
 * 先週までの余りのうち今週の枠に足された分（プラス）か、超過のうち今週の枠から引かれた分（マイナス）を表す。
 * - 均等に割った今週の枠：floor(枠のサイクルの額 × 今週のサイクル内日数 ÷ サイクルの開始日〜目安日の前日の日数)
 * - 目安日が週初め以前（目安日を過ぎた週）は、割り振る日数が残っていないので null
 */
export const weekAllowanceChange = (
  allowance: LinearYen,
  cycleAmount: BoundedYen,
  dates: {
    readonly cycleStart: PlainDate;
    readonly weekStart: PlainDate;
    readonly target: PlainDate;
  },
): Yen | null => {
  const cycleDays = PlainDate.daysUntil(dates.cycleStart, dates.target);
  const daysLeft = PlainDate.daysUntil(dates.weekStart, dates.target);
  if (cycleDays.kind === "reached" || daysLeft.kind === "reached") {
    return null;
  }
  // サイクルの額は 0 以上なので、日数の小さい方で割り振った額は、それぞれで割り振った額の小さい方に等しい
  const share = (days: DayCount): LinearYen => Yen.floorShare(cycleAmount, days, cycleDays.days);
  const even = Yen.min(share(daysLeft.days), share(PlainDate.daysThroughSunday(dates.weekStart)));
  return Yen.combine([allowance], [even]);
};
