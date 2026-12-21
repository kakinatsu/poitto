import type { Result } from "better-result";
import { type DayOfMonth, OffsetDays, settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { Clock } from "../ports";

export type FirstCyclePreview = {
  /** サーバーの時計による JST の今日 */
  readonly today: PlainDate;
  readonly settlementTargetDate: PlainDate;
  /** 今日から精算目安日の前日までの日数 */
  readonly days: number;
};

export type FirstCyclePreviewError = { readonly type: "CalendarOutOfRange" };

/**
 * 今日セットアップした場合の初回サイクルの期間（要件 §5.9、ui-design §6.1 の 5 問目）。
 * 精算目安日は、初回セットアップ（domain の initialSetup）と同じく、今日を開始日・N を既定の 3 日として求める。
 * 読み取りだけなので、セットアップの前後を問わず呼べる
 */
export const previewFirstCycle = (
  deps: { readonly clock: Clock },
  payday: DayOfMonth,
): Result<FirstCyclePreview, FirstCyclePreviewError> => {
  const today = PlainDate.fromInstant(deps.clock.now());
  return settlementTargetDate(today, payday, OffsetDays.initial)
    .map((target) => ({
      today,
      settlementTargetDate: target,
      days: PlainDate.daysBetween(today, target),
    }))
    .mapError((): FirstCyclePreviewError => ({ type: "CalendarOutOfRange" }));
};
