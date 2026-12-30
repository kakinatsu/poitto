// D1 の列の値と、ドメインの型の行き来（schema §1.4・§9）。
// DB から読んだ値も信用せず、ドメインの型を作る関数で確かめる（coding-guide §4.6）。
// 確かめに失敗するのは、CHECK 制約をすり抜けた行か、このコードの誤りなので、例外にして 500 にする（coding-guide §4.4）。
import type { Result } from "better-result";
import { Instant } from "../domain/calendar/instant";
import { IntervalMonths, Month, Year } from "../domain/calendar/month";
import { PlainDate } from "../domain/calendar/plain-date";
import { type Id, Id as IdOps } from "../domain/ids";
import {
  type BoundedYen,
  type PositiveBoundedYen,
  type PositiveYen,
  type SignedBoundedYen,
  Yen,
} from "../domain/money/yen";
import { NonEmptyText } from "../domain/non-empty-text";
import { ReserveSchedule } from "../domain/recurring-cost/reserve-schedule";

/** 確かめに失敗したら、列の名前と値を添えて例外にする */
export const valid = <T, E>(result: Result<T, E>, column: string): T => {
  if (result.isErr()) {
    throw new Error(`DB の値が不正です（${column}）: ${JSON.stringify(result.error)}`);
  }
  return result.value;
};

export const readId = <K extends string>(n: number, column: string): Id<K> =>
  valid(IdOps.of<K>(n), column);

export const readYen = (n: number, column: string): Yen => valid(Yen.of(n), column);

export const readBounded = (n: number, column: string): BoundedYen => valid(Yen.bounded(n), column);

export const readSignedBounded = (n: number, column: string): SignedBoundedYen =>
  valid(Yen.signedBounded(n), column);

/** SQL の CHECK で保証された非 NULL 列を取り出す（未達の分岐を増やさない） */
export const nonNull = <T>(value: T | null, column: string): T => {
  if (value === null) {
    throw new Error(`DB の値が不正です（${column}）: null`);
  }
  return value;
};

/** 計算結果や振替の正の額（1円以上、1億円の上限なし） */
export const readPositiveAmount = (n: number, column: string): PositiveYen =>
  valid(Yen.positive(n), column);

/** 1 件の入力（1億円以下）として読む */
export const readInputAmount = (n: number, column: string): BoundedYen =>
  valid(Yen.input.nonNegative(n), column);

export const readPositiveInputAmount = (n: number, column: string): PositiveBoundedYen =>
  valid(Yen.input.positive(n), column);

/** null も受け取るのは、CHECK で組み合わせを守っている NULL 可の列（配分ルールの名称など）を読むため */
export const readText = (s: string | null, column: string): NonEmptyText => {
  if (s === null) {
    throw new Error(`DB の値が不正です（${column}）: null`);
  }
  return valid(NonEmptyText.of(s), column);
};

export const readOptionalText = (s: string | null, column: string): NonEmptyText | null =>
  s === null ? null : readText(s, column);

/** 時刻は UTC の ISO 8601 で持つ（schema §1.4） */
export const writeInstant = (i: Instant): string => new Date(i).toISOString();

export const readInstant = (s: string, column: string): Instant =>
  valid(Instant.of(Date.parse(s)), column);

/** 暦日は YYYY-MM-DD で持つ（schema §1.4） */
export const writeDate = (d: PlainDate): string => PlainDate.toIsoString(d);

export const readDate = (s: string, column: string): PlainDate => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (match === null) {
    throw new Error(`DB の値が不正です（${column}）: ${s}`);
  }
  return valid(PlainDate.of(Number(match[1]), Number(match[2]), Number(match[3])), column);
};

/** SQLite の真偽値（0・1） */
export const readFlag = (n: number, column: string): boolean => {
  if (n !== 0 && n !== 1) {
    throw new Error(`DB の値が不正です（${column}）: ${n}`);
  }
  return n === 1;
};

/** まとめ払い積立の間隔・基準月・基準年を検証して ReserveSchedule を作る */
export const readReserveSchedule = (
  row: {
    readonly intervalMonths: number;
    readonly renewalMonth: number | null;
    readonly renewalYear: number | null;
  },
  table: string,
): ReserveSchedule => {
  const intervalMonths = valid(IntervalMonths.of(row.intervalMonths), `${table}.interval_months`);
  const renewalMonth = valid(Month.of(row.renewalMonth ?? Number.NaN), `${table}.renewal_month`);
  const renewalYear =
    row.renewalYear === null ? null : valid(Year.of(row.renewalYear), `${table}.renewal_year`);
  if (IntervalMonths.dividesYear(intervalMonths) && renewalYear !== null) {
    throw new Error(`DB の値が不正です（${table}.renewal_year）: ${renewalYear}`);
  }
  return valid(
    ReserveSchedule.of({ intervalMonths, renewalMonth, renewalYear }),
    `${table}.renewal_year`,
  );
};
