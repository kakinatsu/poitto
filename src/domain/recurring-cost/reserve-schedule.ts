import { Result } from "better-result";
import {
  IntervalMonths,
  type Month,
  type PlainMonth,
  PlainMonth as PlainMonthOps,
  type Year,
} from "../calendar/month";
import { type DayOfMonth, dayIn } from "../calendar/payday";
import type { PlainDate } from "../calendar/plain-date";

export type ReserveScheduleFields = {
  readonly intervalMonths: IntervalMonths;
  readonly renewalMonth: Month;
  readonly renewalYear: Year | null;
};

export type ReserveScheduleError = { readonly type: "RenewalYearRequired" };

/**
 * まとめ払い積立の引き落とし間隔と基準の年月（domain-design §3.3、schema §3.4）。
 * 12 の約数（2・3・4・6・12）は月だけで周期が決まるので年を null にそろえ、
 * 約数でなければ年を必須にする。作れるのは ReserveSchedule.of だけ。
 */
export class ReserveSchedule {
  readonly intervalMonths: IntervalMonths;
  readonly renewalMonth: Month;
  readonly renewalYear: Year | null;
  readonly #validated = true;

  private constructor(
    intervalMonths: IntervalMonths,
    renewalMonth: Month,
    renewalYear: Year | null,
  ) {
    this.intervalMonths = intervalMonths;
    this.renewalMonth = renewalMonth;
    this.renewalYear = renewalYear;
  }

  /** 検証を通った値であること。#validated を読む経路がないと TS が未使用とみなすため、公開する */
  get isValidated(): boolean {
    return this.#validated;
  }

  static of(fields: ReserveScheduleFields): Result<ReserveSchedule, ReserveScheduleError> {
    if (IntervalMonths.dividesYear(fields.intervalMonths)) {
      return Result.ok(new ReserveSchedule(fields.intervalMonths, fields.renewalMonth, null));
    }
    if (fields.renewalYear === null) {
      return Result.err({ type: "RenewalYearRequired" });
    }
    return Result.ok(
      new ReserveSchedule(fields.intervalMonths, fields.renewalMonth, fields.renewalYear),
    );
  }
}

/** 基準の年月から target までを intervalMonths で割った余り（0〜N-1）。0 なら引き落とし月 */
const monthOffset = (schedule: ReserveSchedule, target: PlainMonth): number => {
  const anchor: PlainMonth = {
    year: schedule.renewalYear ?? target.year,
    month: schedule.renewalMonth,
  };
  const diff = PlainMonthOps.monthsBetween(anchor, target);
  const n = schedule.intervalMonths;
  return ((diff % n) + n) % n;
};

/** 引き落とし月の判定（基準の年月から N か月おき。前にも同じ間隔でさかのぼる） */
export const isChargeMonth = (schedule: ReserveSchedule, month: PlainMonth): boolean =>
  monthOffset(schedule, month) === 0;

/** onOrBefore 以前で直近の引き落とし日。暦の下限より前にしか無ければ null */
export const lastChargeOnOrBefore = (
  schedule: ReserveSchedule,
  chargeDay: DayOfMonth,
  onOrBefore: PlainDate,
): PlainDate | null => {
  const current = PlainMonthOps.of(onOrBefore);
  const offset = monthOffset(schedule, current);
  const stepBack =
    offset === 0 && dayIn(current, chargeDay) > onOrBefore ? schedule.intervalMonths : offset;
  return PlainMonthOps.addMonths(current, -stepBack).match({
    ok: (month) => dayIn(month, chargeDay),
    err: () => null,
  });
};

/** onOrAfter 以降で最初の引き落とし日。暦の上限より後にしか無ければ null */
export const nextChargeOnOrAfter = (
  schedule: ReserveSchedule,
  chargeDay: DayOfMonth,
  onOrAfter: PlainDate,
): PlainDate | null => {
  const current = PlainMonthOps.of(onOrAfter);
  const offset = monthOffset(schedule, current);
  const stepForward =
    offset === 0
      ? dayIn(current, chargeDay) < onOrAfter
        ? schedule.intervalMonths
        : 0
      : schedule.intervalMonths - offset;
  return PlainMonthOps.addMonths(current, stepForward).match({
    ok: (month) => dayIn(month, chargeDay),
    err: () => null,
  });
};
