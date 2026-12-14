import { Result } from "better-result";
import type { Instant } from "./instant";
import type { PlainMonth } from "./month";

declare const plainDateBrand: unique symbol;

/**
 * JST の暦日。1970-01-01 からの日数（整数）で持つ（coding-guide §4.5）。
 * 中身が整数なので、=== と < でそのまま比べられる。
 * 範囲は 1900-01-01（月曜日）〜9999-12-31。作る関数はすべて、この範囲の外なら失敗する。
 * 下限を月曜日にしたので、週の始まり（weekStart）は範囲の外に出ない。
 */
export type PlainDate = number & { readonly [plainDateBrand]: true };

declare const dayCountBrand: unique symbol;

/** 1 以上の日数 */
export type DayCount = number & { readonly [dayCountBrand]: true };

/** target まで、あと何日か。今日は含めない（要件 §6 サイクル1日あたり目安額、domain-design §9） */
export type DaysUntil =
  | { readonly kind: "ahead"; readonly days: DayCount }
  | { readonly kind: "reached" }; // 当日か、過ぎた

/** 曜日。1 が月曜日、7 が日曜日（ISO 8601） */
export type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type PlainDateError =
  | {
      readonly type: "InvalidDate";
      readonly year: number;
      readonly month: number;
      readonly day: number;
    }
  | { readonly type: "NotIntegerDays"; readonly value: number }
  | { readonly type: "OutOfRange" };

const MS_PER_DAY = 86_400_000;
/** JST は UTC+9 で、夏時間がない（要件 §6 タイムゾーン） */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 1900-01-01 と 9999-12-31 の日数（テストで Date.UTC と照合する） */
const MIN_DAYS = -25_567;
const MAX_DAYS = 2_932_896;

const toUtcDate = (d: PlainDate): Date => new Date(d * MS_PER_DAY);

const inRange = (days: number): Result<PlainDate, PlainDateError> =>
  days >= MIN_DAYS && days <= MAX_DAYS
    ? Result.ok(days as PlainDate)
    : Result.err({ type: "OutOfRange" });

export const PlainDate = {
  min: MIN_DAYS as PlainDate,
  max: MAX_DAYS as PlainDate,

  /**
   * 実在する日付だけを作る。2 月 30 日や 13 月は拒む。
   * Date.UTC は 0〜99 年を 1900 年代とみなすので、0〜99 年も拒まれる（このアプリでは使わない）。
   */
  of(year: number, month: number, day: number): Result<PlainDate, PlainDateError> {
    const ms = Date.UTC(year, month - 1, day);
    const date = new Date(ms);
    // Date.UTC は範囲外の日を翌月へ繰り越し、小数を切り捨てる。
    // 年・月・日がすべて元の値に戻るときだけ、実在する日付とみなす。
    // 小数の年・月・日も、切り捨てで値が変わるので、ここで拒まれる。
    const exists =
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
    return exists
      ? inRange(ms / MS_PER_DAY)
      : Result.err({ type: "InvalidDate", year, month, day });
  },

  /** 時刻を JST の日付にする（要件 §6 タイムゾーン）。Instant の範囲が、PlainDate の範囲に対応する */
  fromInstant: (instant: Instant): PlainDate =>
    Math.floor((instant + JST_OFFSET_MS) / MS_PER_DAY) as PlainDate,

  year: (d: PlainDate): number => toUtcDate(d).getUTCFullYear(),
  /** 1〜12 */
  month: (d: PlainDate): number => toUtcDate(d).getUTCMonth() + 1,
  /** 1〜31 */
  day: (d: PlainDate): number => toUtcDate(d).getUTCDate(),

  /** 日数は整数に限る。0.5 日のような値を足すと、暦日でない値になるため */
  addDays: (d: PlainDate, days: number): Result<PlainDate, PlainDateError> =>
    Number.isSafeInteger(days)
      ? inRange(d + days)
      : Result.err({ type: "NotIntegerDays", value: days }),
  /** b − a の日数。b が a より前なら負になる */
  daysBetween: (a: PlainDate, b: PlainDate): number => b - a,

  daysUntil: (today: PlainDate, target: PlainDate): DaysUntil =>
    target > today ? { kind: "ahead", days: (target - today) as DayCount } : { kind: "reached" },

  dayOfWeek: (d: PlainDate): DayOfWeek => {
    // 1970-01-01 は木曜日（4）
    const zeroBasedFromMonday = (((d + 3) % 7) + 7) % 7;
    return (zeroBasedFromMonday + 1) as DayOfWeek;
  },

  /** 2 つの日付の遅い方 */
  later: (a: PlainDate, b: PlainDate): PlainDate => Math.max(a, b) as PlainDate,

  /** d からその週の日曜日までの日数。d と日曜日を両方含む（1〜7）。今週の枠の日数に使う（要件 §6） */
  daysThroughSunday: (d: PlainDate): DayCount => (8 - PlainDate.dayOfWeek(d)) as DayCount,

  /** その週の月曜日。今週は月〜日（要件 §5.1） */
  weekStart: (d: PlainDate): PlainDate => (d - (PlainDate.dayOfWeek(d) - 1)) as PlainDate,

  /** その月の 1 日。PlainMonth の範囲は PlainDate の範囲と同じなので、失敗しない */
  firstDayOfMonth: (m: PlainMonth): PlainDate =>
    (Date.UTC(m.year, m.month - 1, 1) / MS_PER_DAY) as PlainDate,

  /** その月の日数（28〜31） */
  daysInMonth: (m: PlainMonth): number => new Date(Date.UTC(m.year, m.month, 0)).getUTCDate(),

  /** 例：2026-12-05 */
  toIsoString: (d: PlainDate): string => toUtcDate(d).toISOString().slice(0, 10),
};
