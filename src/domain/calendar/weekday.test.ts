import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { DateRange } from "./date-range";
import { HOLIDAYS } from "./holidays";
import { PlainDate } from "./plain-date";
import { holidayDates, isWeekday, weekdaysBetween } from "./weekday";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const BASE = date(2025, 1, 1);
const arbDate = fc
  .integer({ min: 0, max: 3 * 366 })
  .map((n) => PlainDate.addDays(BASE, n).unwrap());
const daysOf = (r: DateRange): readonly PlainDate[] =>
  r.from > r.to
    ? []
    : Array.from({ length: r.to - r.from + 1 }, (_, i) => PlainDate.addDays(r.from, i).unwrap());

describe("祝日の表（要件 §6 平日）", () => {
  it("どの行も実在する日付で、重複がない", () => {
    const dates = holidayDates(HOLIDAYS);
    expect(dates).toHaveLength(HOLIDAYS.length);
    expect(new Set(dates).size).toBe(HOLIDAYS.length);
  });

  it("2026 年と 2027 年の祝日・休日の数（内閣府の表）", () => {
    const yearOf = (y: number) => HOLIDAYS.filter(([year]) => year === y).length;
    expect([yearOf(2026), yearOf(2027)]).toEqual([18, 17]);
  });

  it("holidayDates：実在しない日付の行は除く", () => {
    expect(
      holidayDates([
        [2027, 2, 29],
        [2027, 1, 1],
      ]),
    ).toEqual([date(2027, 1, 1)]);
  });
});

describe("isWeekday（月〜金のうち、祝日を除いた日）", () => {
  it("例：振替休日・国民の休日は平日でない。土日も平日でない", () => {
    expect(isWeekday(date(2026, 5, 6))).toBe(false); // 振替休日（水）
    expect(isWeekday(date(2026, 9, 22))).toBe(false); // 国民の休日（火）
    expect(isWeekday(date(2027, 3, 22))).toBe(false); // 振替休日（月）
    expect(isWeekday(date(2026, 12, 14))).toBe(true); // 月
    expect(isWeekday(date(2026, 12, 18))).toBe(true); // 金
    expect(isWeekday(date(2026, 12, 19))).toBe(false); // 土
    expect(isWeekday(date(2026, 12, 20))).toBe(false); // 日
  });

  it("土日と祝日の表にある日は平日でなく、それ以外は平日", () => {
    const holidays = new Set(holidayDates(HOLIDAYS));
    fc.assert(
      fc.property(arbDate, (d) => {
        expect(isWeekday(d)).toBe(PlainDate.dayOfWeek(d) <= 5 && !holidays.has(d));
      }),
    );
  });
});

describe("weekdaysBetween（範囲の中の平日の数）", () => {
  it("例：2026 年 12 月 28 日〜2027 年 1 月 27 日（元日と成人の日を除く）", () => {
    // 月〜金は 23 日。うち 1/1（金）と 1/11（月）が祝日
    expect(weekdaysBetween({ from: date(2026, 12, 28), to: date(2027, 1, 27) })).toBe(21);
    expect(weekdaysBetween({ from: date(2026, 12, 14), to: date(2026, 12, 14) })).toBe(1);
    expect(weekdaysBetween({ from: date(2026, 12, 19), to: date(2026, 12, 20) })).toBe(0);
    expect(weekdaysBetween({ from: date(2026, 12, 15), to: date(2026, 12, 14) })).toBe(0);
    // 範囲の両端が祝日でも、祝日として除く
    expect(weekdaysBetween({ from: date(2027, 1, 1), to: date(2027, 1, 1) })).toBe(0);
    expect(weekdaysBetween({ from: date(2026, 12, 31), to: date(2027, 1, 1) })).toBe(1);
  });

  it("1 日ずつ isWeekday で数えた数と一致する", () => {
    fc.assert(
      fc.property(arbDate, fc.integer({ min: -3, max: 60 }), (from, n) => {
        const to = PlainDate.addDays(from, n).unwrap();
        const range = { from, to };
        expect(weekdaysBetween(range)).toBe(daysOf(range).filter(isWeekday).length);
      }),
    );
  });

  it("範囲を 2 つに分けて数えた和と一致し、範囲の日数を超えない", () => {
    fc.assert(
      fc.property(arbDate, fc.nat({ max: 400 }), fc.nat({ max: 400 }), (from, a, b) => {
        const mid = PlainDate.addDays(from, Math.min(a, b)).unwrap();
        const to = PlainDate.addDays(from, Math.max(a, b)).unwrap();
        const whole = weekdaysBetween({ from, to });
        const left = weekdaysBetween({ from, to: mid });
        const right = weekdaysBetween({ from: PlainDate.addDays(mid, 1).unwrap(), to });
        expect(left + right).toBe(whole);
        expect(whole).toBeLessThanOrEqual(to - from + 1);
      }),
    );
  });
});
