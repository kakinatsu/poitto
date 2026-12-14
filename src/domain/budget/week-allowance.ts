import { PlainDate } from "../calendar/plain-date";
import { type LinearYen, Yen } from "../money/yen";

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
