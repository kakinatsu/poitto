import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IntervalMonths, Month, PlainMonth, Year } from "../calendar/month";
import { DayOfMonth, dayIn } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import {
  isChargeMonth,
  lastChargeOnOrBefore,
  nextChargeOnOrAfter,
  ReserveSchedule,
} from "./reserve-schedule";

const interval = (n: number): IntervalMonths => IntervalMonths.of(n).unwrap();
const month = (m: number): Month => Month.of(m).unwrap();
const year = (y: number): Year => Year.of(y).unwrap();
const day = (d: number): DayOfMonth => DayOfMonth.of(d).unwrap();
const pm = (y: number, m: number): PlainMonth => PlainMonth.from(y, month(m)).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const schedule = (n: number, m: number, y: number | null): ReserveSchedule =>
  ReserveSchedule.of({
    intervalMonths: interval(n),
    renewalMonth: month(m),
    renewalYear: y === null ? null : year(y),
  }).unwrap();

describe("ReserveSchedule.of", () => {
  it("12 の約数は年を null にそろえ、約数でなければ年を必須にする", () => {
    const annual = schedule(12, 11, 2027);
    expect(annual.isValidated).toBe(true);
    expect(annual.intervalMonths).toBe(12);
    expect(annual.renewalMonth).toBe(11);
    expect(annual.renewalYear).toBeNull();

    const everyTwo = schedule(2, 1, 2027);
    expect(everyTwo.renewalYear).toBeNull();

    const everyFive = schedule(5, 1, 2027);
    expect(everyFive.isValidated).toBe(true);
    expect(everyFive.renewalYear).toBe(2027);

    expect(
      ReserveSchedule.of({
        intervalMonths: interval(5),
        renewalMonth: month(1),
        renewalYear: null,
      }),
    ).toEqual(Result.err({ type: "RenewalYearRequired" }));
    expect(
      ReserveSchedule.of({
        intervalMonths: interval(24),
        renewalMonth: month(3),
        renewalYear: null,
      }),
    ).toEqual(Result.err({ type: "RenewalYearRequired" }));
  });
});

describe("isChargeMonth（Issue #196 例 3）", () => {
  it("N=2・3・5・24・12 の引き落とし月と、その前のさかのぼり", () => {
    const s2 = schedule(2, 1, null);
    expect(isChargeMonth(s2, pm(2026, 11))).toBe(true);
    expect(isChargeMonth(s2, pm(2026, 12))).toBe(false);
    expect(isChargeMonth(s2, pm(2027, 1))).toBe(true);
    expect(isChargeMonth(s2, pm(2027, 2))).toBe(false);
    expect(isChargeMonth(s2, pm(2027, 3))).toBe(true);
    expect(isChargeMonth(s2, pm(2027, 5))).toBe(true);

    const s3 = schedule(3, 1, null);
    expect(isChargeMonth(s3, pm(2026, 10))).toBe(true);
    expect(isChargeMonth(s3, pm(2027, 1))).toBe(true);
    expect(isChargeMonth(s3, pm(2027, 4))).toBe(true);
    expect(isChargeMonth(s3, pm(2027, 7))).toBe(true);
    expect(isChargeMonth(s3, pm(2027, 3))).toBe(false);

    const s5 = schedule(5, 1, 2027);
    expect(isChargeMonth(s5, pm(2026, 8))).toBe(true);
    expect(isChargeMonth(s5, pm(2027, 1))).toBe(true);
    expect(isChargeMonth(s5, pm(2027, 6))).toBe(true);
    expect(isChargeMonth(s5, pm(2027, 11))).toBe(true);
    expect(isChargeMonth(s5, pm(2028, 4))).toBe(true);
    expect(isChargeMonth(s5, pm(2028, 1))).toBe(false);

    const s24 = schedule(24, 3, 2027);
    expect(isChargeMonth(s24, pm(2025, 3))).toBe(true);
    expect(isChargeMonth(s24, pm(2027, 3))).toBe(true);
    expect(isChargeMonth(s24, pm(2028, 3))).toBe(false);
    expect(isChargeMonth(s24, pm(2029, 3))).toBe(true);

    const s12 = schedule(12, 11, null);
    expect(isChargeMonth(s12, pm(2027, 11))).toBe(true);
    expect(isChargeMonth(s12, pm(2028, 11))).toBe(true);
    expect(isChargeMonth(s12, pm(2028, 10))).toBe(false);
  });
});

describe("lastChargeOnOrBefore / nextChargeOnOrAfter", () => {
  it("当日・前日・翌日・月末丸め・暦の端を正しく扱う", () => {
    const s24 = schedule(24, 3, 2027);
    expect(lastChargeOnOrBefore(s24, day(20), date(2027, 3, 19))).toBe(date(2025, 3, 20));
    expect(lastChargeOnOrBefore(s24, day(20), date(2027, 3, 20))).toBe(date(2027, 3, 20));
    expect(lastChargeOnOrBefore(s24, day(20), date(2027, 3, 21))).toBe(date(2027, 3, 20));
    expect(lastChargeOnOrBefore(s24, day(20), date(2028, 3, 20))).toBe(date(2027, 3, 20));

    expect(nextChargeOnOrAfter(s24, day(20), date(2027, 3, 19))).toBe(date(2027, 3, 20));
    expect(nextChargeOnOrAfter(s24, day(20), date(2027, 3, 20))).toBe(date(2027, 3, 20));
    expect(nextChargeOnOrAfter(s24, day(20), date(2027, 3, 21))).toBe(date(2029, 3, 20));
    expect(nextChargeOnOrAfter(s24, day(20), date(2028, 3, 20))).toBe(date(2029, 3, 20));

    // 月末丸め（2 月 31 日 → 28 日／29 日）
    const s12Feb = schedule(12, 2, null);
    expect(nextChargeOnOrAfter(s12Feb, day(31), date(2028, 2, 29))).toBe(date(2028, 2, 29));
    expect(lastChargeOnOrBefore(s12Feb, day(31), date(2029, 2, 27))).toBe(date(2028, 2, 29));
    expect(lastChargeOnOrBefore(s12Feb, day(31), date(2029, 2, 28))).toBe(date(2029, 2, 28));

    // 暦の下限・上限を超えるときは null
    expect(lastChargeOnOrBefore(schedule(60, 1, 1904), day(15), date(1900, 1, 15))).toBeNull();
    expect(nextChargeOnOrAfter(schedule(60, 12, 9995), day(15), date(9999, 12, 16))).toBeNull();
  });

  it("性質：連続する引き落とし月の間隔が常に N か月で、次の引き落とし月で保存し直しても変わらない", () => {
    const arbSchedule = fc
      .tuple(
        fc.integer({ min: 2, max: 60 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 2000, max: 2080 }),
      )
      .map(([n, m, y]) => schedule(n, m, y));
    const arbDay = fc.integer({ min: 1, max: 31 }).map(day);
    const arbDate = fc
      .tuple(fc.integer({ min: 2010, max: 2060 }), fc.integer({ min: 1, max: 12 }))
      .map(([y, m]) => date(y, m, 15));

    fc.assert(
      fc.property(arbSchedule, arbDay, arbDate, (s, d, refDate) => {
        // 連続する引き落とし月の間隔が N
        const start = PlainMonth.of(refDate);
        const chargeMonths = Array.from({ length: 130 }, (_, i) =>
          PlainMonth.addMonths(start, i).unwrap(),
        ).filter((m) => isChargeMonth(s, m));
        for (let i = 1; i < chargeMonths.length; i += 1) {
          const prev = chargeMonths[i - 1];
          const curr = chargeMonths[i];
          if (prev === undefined || curr === undefined) {
            throw new Error("unreachable");
          }
          expect(PlainMonth.monthsBetween(prev, curr)).toBe(s.intervalMonths);
        }

        // lastChargeOnOrBefore <= refDate <= nextChargeOnOrAfter、かつ間に別の引き落とし日がない
        const last = lastChargeOnOrBefore(s, d, refDate);
        const next = nextChargeOnOrAfter(s, d, refDate);
        if (last === null || next === null) {
          throw new Error("expected in-range dates");
        }
        expect(last).toBeLessThanOrEqual(refDate);
        expect(next).toBeGreaterThanOrEqual(refDate);
        expect(isChargeMonth(s, PlainMonth.of(last))).toBe(true);
        expect(last).toBe(dayIn(PlainMonth.of(last), d));
        expect(isChargeMonth(s, PlainMonth.of(next))).toBe(true);
        expect(next).toBe(dayIn(PlainMonth.of(next), d));

        const betweenCount = PlainMonth.monthsBetween(PlainMonth.of(last), PlainMonth.of(next));
        expect(betweenCount === 0 || betweenCount === s.intervalMonths).toBe(true);

        // nextChargeOnOrAfter の年月で再登録しても、引き落とし月の並びが変わらない
        const nextMonth = PlainMonth.of(next);
        const reanchored = ReserveSchedule.of({
          intervalMonths: s.intervalMonths,
          renewalMonth: nextMonth.month,
          renewalYear: nextMonth.year,
        }).unwrap();
        for (let offset = -12; offset <= 72; offset += 1) {
          const target = PlainMonth.addMonths(nextMonth, offset).unwrap();
          expect(isChargeMonth(reanchored, target)).toBe(isChargeMonth(s, target));
        }
      }),
    );
  });
});
