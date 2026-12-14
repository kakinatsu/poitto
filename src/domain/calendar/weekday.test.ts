import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOLIDAY_LIST, isHoliday, WEEKDAY_HOLIDAYS } from "./holidays";
import { PlainDate } from "./plain-date";
import {
  type DateRange,
  dateRangeAfter,
  dateRangeBefore,
  dateRangeBetweenExclusive,
  isWeekday,
  maxDate,
  weekCycleDays,
  weekdaysBetween,
} from "./weekday";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const iso = PlainDate.toIsoString;

const EXPECTED_2026_HOLIDAYS = [
  "2026-01-01",
  "2026-01-12",
  "2026-02-11",
  "2026-02-23",
  "2026-03-20",
  "2026-04-29",
  "2026-05-03",
  "2026-05-04",
  "2026-05-05",
  "2026-05-06",
  "2026-07-20",
  "2026-08-11",
  "2026-09-21",
  "2026-09-22",
  "2026-09-23",
  "2026-10-12",
  "2026-11-03",
  "2026-11-23",
];

const EXPECTED_2027_HOLIDAYS = [
  "2027-01-01",
  "2027-01-11",
  "2027-02-11",
  "2027-02-23",
  "2027-03-21",
  "2027-03-22",
  "2027-04-29",
  "2027-05-03",
  "2027-05-04",
  "2027-05-05",
  "2027-07-19",
  "2027-08-11",
  "2027-09-20",
  "2027-09-23",
  "2027-10-11",
  "2027-11-03",
  "2027-11-23",
];

const naiveWeekdaysBetween = (range: DateRange): number => {
  if (range.from > range.to) return 0;
  let count = 0;
  for (let d = range.from; d <= range.to; d = PlainDate.addDays(d, 1).unwrap()) {
    if (isWeekday(d)) count += 1;
    if (d === PlainDate.max) break;
  }
  return count;
};

describe("祝日と平日（要件 §4 用語・§6、domain-design §4.1）", () => {
  it("2026〜2027 年の国民の祝日・振替休日・国民の休日はすべて登録され、平日でない", () => {
    const all = [...EXPECTED_2026_HOLIDAYS, ...EXPECTED_2027_HOLIDAYS];
    expect(HOLIDAY_LIST.map(iso)).toEqual(all);
    expect(WEEKDAY_HOLIDAYS.map(iso)).not.toContain("2026-05-03");
    expect(WEEKDAY_HOLIDAYS.map(iso)).not.toContain("2027-03-21");
    expect(WEEKDAY_HOLIDAYS).toHaveLength(33);
    for (const h of HOLIDAY_LIST) {
      expect(isHoliday(h)).toBe(true);
      expect(isWeekday(h)).toBe(false);
    }
    // 金曜日の祝日（2026-03-20・2027-01-01）は平日扱いから引かれ、日曜日の祝日（2026-05-03・2027-03-21）は二重に引かれない
    expect(weekdaysBetween({ from: date(2026, 3, 20), to: date(2026, 3, 20) })).toBe(0);
    expect(weekdaysBetween({ from: date(2027, 1, 1), to: date(2027, 1, 1) })).toBe(0);
    expect(weekdaysBetween({ from: date(2026, 5, 2), to: date(2026, 5, 4) })).toBe(0);
    expect(weekdaysBetween({ from: date(2027, 3, 20), to: date(2027, 3, 23) })).toBe(1);
    // 境界：祝日ちょうどから始まる・祝日ちょうどで終わる範囲
    expect(weekdaysBetween({ from: date(2026, 1, 1), to: date(2026, 1, 2) })).toBe(1);
    expect(weekdaysBetween({ from: date(2025, 12, 31), to: date(2026, 1, 1) })).toBe(1);
  });

  it("祝日以外の平日は true、土日は false。表にない年は土日でなければ平日とみなす", () => {
    expect(isWeekday(date(2026, 12, 7))).toBe(true); // 月
    expect(isWeekday(date(2026, 12, 11))).toBe(true); // 金
    expect(isWeekday(date(2026, 12, 12))).toBe(false); // 土
    expect(isWeekday(date(2026, 12, 13))).toBe(false); // 日
    expect(isWeekday(date(2028, 1, 3))).toBe(true); // 表にない年の月曜
    expect(isWeekday(date(2028, 1, 1))).toBe(false); // 表にない年の土曜
  });

  it("性質：土日と祝日の表にある日は平日でない。weekdaysBetween は分割した和と一致し、日数を超えない", () => {
    const start2026 = date(2026, 1, 1);
    const arb2627 = fc
      .integer({ min: 0, max: 730 })
      .map((n) => PlainDate.addDays(start2026, n).unwrap());

    fc.assert(
      fc.property(arb2627, arb2627, arb2627, (a, b, mid) => {
        const range = a <= b ? { from: a, to: b } : { from: b, to: a };
        const days = PlainDate.daysBetween(range.from, range.to) + 1;
        const count = weekdaysBetween(range);
        expect(count).toBeLessThanOrEqual(days);
        expect(count).toBeGreaterThanOrEqual(0);
        if (mid >= range.from && mid < range.to) {
          const left = { from: range.from, to: mid };
          const right = { from: PlainDate.addDays(mid, 1).unwrap(), to: range.to };
          expect(weekdaysBetween(left) + weekdaysBetween(right)).toBe(count);
        }
      }),
    );
  });

  it("性質：weekdaysBetween は 1 日ずつ isWeekday を数えた結果と一致する", () => {
    const base = date(2026, 1, 1);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 720 }),
        fc.integer({ min: 0, max: 40 }),
        (offset, len) => {
          const from = PlainDate.addDays(base, offset).unwrap();
          const to = PlainDate.addDays(from, len).unwrap();
          expect(weekdaysBetween({ from, to })).toBe(naiveWeekdaysBetween({ from, to }));
        },
      ),
    );
    expect(weekdaysBetween({ from: date(2026, 12, 10), to: date(2026, 12, 9) })).toBe(0);
    // 8 日間の範囲（Math.floor/Math.ceil の差と全曜日開始をカバー）
    expect(weekdaysBetween({ from: date(2026, 12, 7), to: date(2026, 12, 14) })).toBe(6);
  });
});

describe("DateRange と weekCycleDays", () => {
  const empty = { from: PlainDate.max, to: PlainDate.min };

  it("dateRangeBefore：start 〜 endExclusive の前日（同日や逆転、min 境界は空）", () => {
    const d = date(2026, 12, 10);
    expect(dateRangeBefore(date(2026, 12, 1), d)).toEqual({
      from: date(2026, 12, 1),
      to: date(2026, 12, 9),
    });
    expect(dateRangeBefore(d, d)).toEqual(empty);
    expect(dateRangeBefore(PlainDate.min, PlainDate.min)).toEqual(empty);
    expect(dateRangeBefore(date(2026, 12, 11), d)).toEqual(empty);
  });

  it("dateRangeAfter：afterExclusive の翌日 〜 to（同日や逆転、max 境界は空）", () => {
    const d = date(2026, 12, 10);
    expect(dateRangeAfter(d, date(2026, 12, 15))).toEqual({
      from: date(2026, 12, 11),
      to: date(2026, 12, 15),
    });
    expect(dateRangeAfter(d, d)).toEqual(empty);
    expect(dateRangeAfter(PlainDate.max, PlainDate.max)).toEqual(empty);
    expect(dateRangeAfter(date(2026, 12, 11), d)).toEqual(empty);
  });

  it("dateRangeBetweenExclusive：両端を除く範囲（隣接や max 境界は空）", () => {
    const d = date(2026, 12, 10);
    expect(dateRangeBetweenExclusive(d, date(2026, 12, 12))).toEqual({
      from: date(2026, 12, 11),
      to: date(2026, 12, 11),
    });
    expect(dateRangeBetweenExclusive(d, date(2026, 12, 11))).toEqual(empty);
    expect(dateRangeBetweenExclusive(d, d)).toEqual(empty);
    expect(dateRangeBetweenExclusive(PlainDate.max, PlainDate.max)).toEqual(empty);
  });

  it("weekCycleDays：週初めから目安日前日までの今週日数と残り日数", () => {
    // 月曜始まり・残り 21 日 → 今週 7 日・残り 21 日
    expect(weekCycleDays(date(2026, 12, 7), date(2026, 12, 28))).toEqual({
      kind: "ahead",
      daysInWeek: 7,
      remainingDays: 21,
    });
    // 水曜始まり（サイクル開始日が水曜）・残り 5 日より少ない 3 日
    expect(weekCycleDays(date(2026, 12, 9), date(2026, 12, 12))).toEqual({
      kind: "ahead",
      daysInWeek: 3,
      remainingDays: 3,
    });
    // 日曜始まり・残り 10 日 → 今週 1 日
    expect(weekCycleDays(date(2026, 12, 13), date(2026, 12, 23))).toEqual({
      kind: "ahead",
      daysInWeek: 1,
      remainingDays: 10,
    });
    // 目安日当日と過ぎた日
    expect(weekCycleDays(date(2026, 12, 7), date(2026, 12, 7))).toEqual({ kind: "reached" });
    expect(weekCycleDays(date(2026, 12, 8), date(2026, 12, 7))).toEqual({ kind: "reached" });
  });

  it("maxDate：遅い方の日付を返す", () => {
    const a = date(2026, 12, 7);
    const b = date(2026, 12, 9);
    expect(maxDate(a, b)).toBe(b);
    expect(maxDate(b, a)).toBe(b);
    expect(maxDate(a, a)).toBe(a);
  });

  it("weekdaysBetween：複数日にまたがる逆順範囲でも 0 を返す", () => {
    expect(weekdaysBetween({ from: date(2026, 5, 10), to: date(2026, 5, 5) })).toBe(0);
    expect(weekdaysBetween({ from: date(2026, 7, 1), to: date(2026, 5, 1) })).toBe(0);
  });
});
