import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IntervalMonths, Month, PlainMonth, Year } from "./month";

const month = (m: number): Month => Month.of(m).unwrap();
const plainMonth = (y: number, m: number): PlainMonth => PlainMonth.from(y, month(m)).unwrap();

describe("IntervalMonths（まとめ払い積立の間隔）", () => {
  it("2〜60 の整数だけを受け入れ、範囲外と小数を拒む", () => {
    expect(IntervalMonths.min).toBe(2);
    expect(IntervalMonths.max).toBe(60);
    expect(IntervalMonths.annual).toBe(12);
    expect(IntervalMonths.of(2)).toEqual(Result.ok(2));
    expect(IntervalMonths.of(60)).toEqual(Result.ok(60));
    for (const bad of [1, 0, -2, 61, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(IntervalMonths.of(bad)).toEqual(
        Result.err({ type: "InvalidIntervalMonths", value: bad }),
      );
    }
  });

  it("12 の約数（2・3・4・6・12）だけを true にする", () => {
    const divisors = new Set([2, 3, 4, 6, 12]);
    for (let n = 2; n <= 60; n += 1) {
      expect(IntervalMonths.dividesYear(IntervalMonths.of(n).unwrap())).toBe(divisors.has(n));
    }
  });
});

describe("PlainMonth.monthsBetween / addMonths", () => {
  it("monthsBetween と addMonths が逆演算になる", () => {
    expect(PlainMonth.monthsBetween(plainMonth(2027, 1), plainMonth(2027, 1))).toBe(0);
    expect(PlainMonth.monthsBetween(plainMonth(2027, 1), plainMonth(2028, 3))).toBe(14);
    expect(PlainMonth.monthsBetween(plainMonth(2028, 3), plainMonth(2027, 1))).toBe(-14);

    fc.assert(
      fc.property(
        fc.integer({ min: 1950, max: 2100 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: -240, max: 240 }),
        (y, m, delta) => {
          const base = plainMonth(y, m);
          const shifted = PlainMonth.addMonths(base, delta).unwrap();
          expect(PlainMonth.monthsBetween(base, shifted)).toBe(delta);
          expect(PlainMonth.addMonths(shifted, -delta)).toEqual(Result.ok(base));
        },
      ),
    );
  });

  it("暦の範囲の境界と整数以外の値を扱う", () => {
    const min = plainMonth(1900, 1);
    const max = plainMonth(9999, 12);
    expect(PlainMonth.addMonths(min, 0)).toEqual(Result.ok(min));
    expect(PlainMonth.addMonths(min, -1)).toEqual(Result.err({ type: "OutOfRange" }));
    expect(PlainMonth.addMonths(max, 0)).toEqual(Result.ok(max));
    expect(PlainMonth.addMonths(max, 1)).toEqual(Result.err({ type: "OutOfRange" }));
    expect(PlainMonth.addMonths(plainMonth(2026, 12), 1)).toEqual(Result.ok(plainMonth(2027, 1)));
    expect(PlainMonth.addMonths(plainMonth(2027, 1), -1)).toEqual(Result.ok(plainMonth(2026, 12)));
    for (const bad of [0.5, -1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(PlainMonth.addMonths(plainMonth(2026, 1), bad)).toEqual(
        Result.err({ type: "OutOfRange" }),
      );
    }
    expect(Year.of(1900)).toEqual(Result.ok(1900));
    expect(Year.of(9999)).toEqual(Result.ok(9999));
  });
});
