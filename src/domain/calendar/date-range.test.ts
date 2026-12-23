import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DateRange } from "./date-range";
import { PlainDate } from "./plain-date";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const iso = PlainDate.toIsoString;
const isoRange = (r: DateRange) => [iso(r.from), iso(r.to)];
const BASE = date(2000, 1, 1);
const arbDate = fc.integer({ min: 0, max: 36_500 }).map((n) => PlainDate.addDays(BASE, n).unwrap());

/** 範囲の日を 1 日ずつ並べる（テスト用の素朴な実装） */
const daysOf = (r: DateRange): readonly PlainDate[] =>
  r.from > r.to
    ? []
    : Array.from({ length: r.to - r.from + 1 }, (_, i) => PlainDate.addDays(r.from, i).unwrap());

describe("DateRange の作り方（要件 §6 の期間）", () => {
  it("fromUntil：開始日〜目安日の前日。目安日が開始日以前なら空", () => {
    expect(isoRange(DateRange.fromUntil(date(2026, 12, 28), date(2027, 1, 28)))).toEqual([
      "2026-12-28",
      "2027-01-27",
    ]);
    expect(DateRange.fromUntil(date(2026, 12, 28), date(2026, 12, 28))).toEqual(DateRange.empty);
    expect(DateRange.fromUntil(PlainDate.min, PlainDate.min)).toEqual(DateRange.empty);
  });

  it("afterThrough：前回の精算日の翌日〜今回の精算日。今回が前回以前なら空", () => {
    expect(isoRange(DateRange.afterThrough(date(2026, 11, 28), date(2026, 12, 28)))).toEqual([
      "2026-11-29",
      "2026-12-28",
    ]);
    expect(isoRange(DateRange.afterThrough(date(2026, 12, 27), date(2026, 12, 28)))).toEqual([
      "2026-12-28",
      "2026-12-28",
    ]);
    expect(DateRange.afterThrough(date(2026, 12, 28), date(2026, 12, 28))).toEqual(DateRange.empty);
    expect(DateRange.afterThrough(PlainDate.max, PlainDate.max)).toEqual(DateRange.empty);
  });

  it("between：精算日の翌日〜次の給料日の前日。間に日が無ければ空", () => {
    expect(isoRange(DateRange.between(date(2026, 12, 28), date(2027, 1, 25)))).toEqual([
      "2026-12-29",
      "2027-01-24",
    ]);
    expect(isoRange(DateRange.between(date(2026, 12, 28), date(2026, 12, 30)))).toEqual([
      "2026-12-29",
      "2026-12-29",
    ]);
    expect(DateRange.between(date(2026, 12, 28), date(2026, 12, 29))).toEqual(DateRange.empty);
    expect(DateRange.between(PlainDate.max, PlainDate.max)).toEqual(DateRange.empty);
  });

  it("3 つとも、端の日の含め方が定義どおり", () => {
    const allDays = daysOf({ from: BASE, to: PlainDate.addDays(BASE, 36_600).unwrap() });
    const days = (r: DateRange) => daysOf(r).map(iso);
    const between = (lo: number, hi: number) => allDays.filter((d) => d >= lo && d <= hi).map(iso);
    fc.assert(
      fc.property(arbDate, arbDate, (a, b) => {
        expect(days(DateRange.fromUntil(a, b))).toEqual(between(a, b - 1));
        expect(days(DateRange.afterThrough(a, b))).toEqual(between(a + 1, b));
        expect(days(DateRange.between(a, b))).toEqual(between(a + 1, b - 1));
      }),
      { numRuns: 30 },
    );
  });
});

describe("DateRange.contains・months", () => {
  it("contains：両端を含む", () => {
    const r = { from: date(2026, 12, 1), to: date(2026, 12, 3) };
    expect(DateRange.contains(r, date(2026, 11, 30))).toBe(false);
    expect(DateRange.contains(r, date(2026, 12, 1))).toBe(true);
    expect(DateRange.contains(r, date(2026, 12, 3))).toBe(true);
    expect(DateRange.contains(r, date(2026, 12, 4))).toBe(false);
  });

  it("days：範囲の日を古い順に返す。両端を含み、空なら空", () => {
    expect(DateRange.days({ from: date(2026, 12, 30), to: date(2027, 1, 2) }).map(iso)).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(DateRange.days({ from: date(2026, 12, 5), to: date(2026, 12, 5) })).toEqual([
      date(2026, 12, 5),
    ]);
    expect(DateRange.days({ from: date(2026, 12, 5), to: date(2026, 12, 4) })).toEqual([]);
    expect(DateRange.days(DateRange.empty)).toEqual([]);
  });

  it("months：範囲の日が属する月を古い順に、重複なく返す。空なら空", () => {
    expect(DateRange.months({ from: date(2026, 11, 29), to: date(2027, 1, 2) })).toEqual([
      { year: 2026, month: 11 },
      { year: 2026, month: 12 },
      { year: 2027, month: 1 },
    ]);
    expect(DateRange.months({ from: date(2026, 12, 5), to: date(2026, 12, 5) })).toEqual([
      { year: 2026, month: 12 },
    ]);
    expect(DateRange.months(DateRange.empty)).toEqual([]);
    expect(DateRange.months({ from: date(2026, 12, 5), to: date(2026, 12, 4) })).toEqual([]);
    fc.assert(
      fc.property(arbDate, fc.integer({ min: 0, max: 800 }), (from, n) => {
        const r = { from, to: PlainDate.addDays(from, n).unwrap() };
        const expected = [
          ...new Map(
            daysOf(r).map((d) => [`${PlainDate.year(d)}-${PlainDate.month(d)}`, d]),
          ).values(),
        ].map((d) => ({ year: PlainDate.year(d), month: PlainDate.month(d) }));
        expect(DateRange.months(r)).toEqual(expected);
      }),
      { numRuns: 50 },
    );
  });
});
