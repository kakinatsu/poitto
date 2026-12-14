import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Month, PlainMonth, Year } from "./month";
import {
  DayOfMonth,
  dayIn,
  nextPaydayAfter,
  OffsetDays,
  paydayIn,
  payMonth,
  samePayPeriod,
  settlementTargetDate,
} from "./payday";
import { PlainDate } from "./plain-date";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const iso = PlainDate.toIsoString;
const payday = (n: number): DayOfMonth => DayOfMonth.of(n).unwrap();
const offset = (n: number): OffsetDays => OffsetDays.of(n).unwrap();
const month = (y: number, m: number): PlainMonth =>
  PlainMonth.from(y, Month.of(m).unwrap()).unwrap();

const MIN = date(2000, 1, 1);
const arbDate = fc.integer({ min: 0, max: 36_500 }).map((n) => PlainDate.addDays(MIN, n).unwrap());
const outOfRange = Result.err({ type: "OutOfRange" });
const arbPayday = fc.integer({ min: 1, max: 31 }).map(payday);
const arbOffset = fc.integer({ min: 0, max: 27 }).map(offset);

describe("値の型", () => {
  it("DayOfMonth は 1〜31 の整数", () => {
    expect(DayOfMonth.of(1)).toEqual(Result.ok(1));
    expect(DayOfMonth.of(31)).toEqual(Result.ok(31));
    for (const n of [0, 32, 1.5]) {
      expect(DayOfMonth.of(n)).toEqual(Result.err({ type: "InvalidDayOfMonth", value: n }));
    }
  });

  it("OffsetDays は 0〜27 の整数", () => {
    expect(OffsetDays.of(0)).toEqual(Result.ok(0));
    expect(OffsetDays.of(27)).toEqual(Result.ok(27));
    for (const n of [-1, 28, 1.5]) {
      expect(OffsetDays.of(n)).toEqual(Result.err({ type: "InvalidOffsetDays", value: n }));
    }
    const r = OffsetDays.of(-0);
    expect(r.isOk() && Object.is(r.value, 0)).toBe(true);
  });

  it("Month は 1〜12 の整数", () => {
    expect(Month.of(1)).toEqual(Result.ok(1));
    expect(Month.of(12)).toEqual(Result.ok(12));
    for (const n of [0, 13, 1.5]) {
      expect(Month.of(n)).toEqual(Result.err({ type: "InvalidMonth", value: n }));
    }
  });

  it("前の月・次の月は年をまたぐ", () => {
    expect(PlainMonth.previous(month(2026, 1))).toEqual(Result.ok(month(2025, 12)));
    expect(PlainMonth.previous(month(2026, 7))).toEqual(Result.ok(month(2026, 6)));
    expect(PlainMonth.next(month(2026, 12))).toEqual(Result.ok(month(2027, 1)));
    expect(PlainMonth.next(month(2026, 7))).toEqual(Result.ok(month(2026, 8)));
    expect(PlainMonth.of(date(2026, 12, 5))).toEqual(month(2026, 12));
  });

  it("年は検証済みの型なので、スプレッドで年だけを書き換えて範囲の外の月を作れない（tsc --noEmit で確かめる）", () => {
    const m = month(9999, 12);
    // @ts-expect-error m.year + 1 は number で、Year ではない
    const next: PlainMonth = { ...m, year: m.year + 1 };
    // @ts-expect-error 生の number の年は、Year ではない
    const literal: PlainMonth = { year: 10_000, month: 1 };
    // 型エラーを無視して作った値は、範囲の外になる（だから型で防ぐ）
    expect([next.year, literal.year]).toEqual([10_000, 10_000]);
    expect(Year.of(10_000)).toEqual(outOfRange);
    expect(Year.of(9_999)).toEqual(Result.ok(9_999));
  });

  it("PlainMonth の範囲は 1900 年 1 月〜9999 年 12 月。外は OutOfRange", () => {
    const jan = Month.of(1).unwrap();
    expect(PlainMonth.from(1900, jan)).toEqual(Result.ok({ year: 1900, month: 1 }));
    expect(PlainMonth.from(9999, jan)).toEqual(Result.ok({ year: 9999, month: 1 }));
    for (const y of [1899, 10_000, 2026.5]) {
      expect(PlainMonth.from(y, jan)).toEqual(outOfRange);
    }
    expect(PlainMonth.previous(month(1900, 1))).toEqual(outOfRange);
    expect(PlainMonth.next(month(9999, 12))).toEqual(outOfRange);
    expect(PlainMonth.previous(month(1900, 2))).toEqual(Result.ok(month(1900, 1)));
    expect(PlainMonth.next(month(9999, 11))).toEqual(Result.ok(month(9999, 12)));
  });
});

describe("paydayIn（その月にない日は月末日。要件 §5.4）", () => {
  it("例", () => {
    expect(iso(paydayIn(month(2026, 12), payday(25)))).toBe("2026-12-25");
    expect(iso(paydayIn(month(2026, 2), payday(31)))).toBe("2026-02-28");
    expect(iso(paydayIn(month(2028, 2), payday(30)))).toBe("2028-02-29");
    expect(iso(paydayIn(month(2026, 4), payday(31)))).toBe("2026-04-30");
    expect(iso(paydayIn(month(2026, 1), payday(1)))).toBe("2026-01-01");
  });

  it("結果は必ずその月の中にあり、給料日の日を超えない", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2099 }),
        fc.integer({ min: 1, max: 12 }),
        arbPayday,
        (y, m, p) => {
          const d = paydayIn(month(y, m), p);
          expect(PlainDate.year(d)).toBe(y);
          expect(PlainDate.month(d)).toBe(m);
          expect(PlainDate.day(d)).toBeLessThanOrEqual(p);
        },
      ),
    );
  });
});

describe("payMonth（給料月。要件 §4 用語）", () => {
  it("例：給料日 25 日で 1 月 2 日に精算するなら 12 月", () => {
    expect(payMonth(date(2027, 1, 2), payday(25))).toEqual(Result.ok(month(2026, 12)));
  });

  it("給料日の当日は、その月", () => {
    expect(payMonth(date(2026, 12, 25), payday(25))).toEqual(Result.ok(month(2026, 12)));
    expect(payMonth(date(2026, 12, 24), payday(25))).toEqual(Result.ok(month(2026, 11)));
  });

  it("範囲の端：1900 年 1 月の給料日より前は、前の月が無いので失敗する", () => {
    expect(payMonth(date(1900, 1, 24), payday(25))).toEqual(outOfRange);
    expect(payMonth(date(1900, 1, 25), payday(25))).toEqual(Result.ok(month(1900, 1)));
  });

  it("結果の月の給料日は date 以前で、その次の給料日は date より後", () => {
    fc.assert(
      fc.property(arbDate, arbPayday, (d, p) => {
        const m = payMonth(d, p).unwrap();
        expect(paydayIn(m, p)).toBeLessThanOrEqual(d);
        expect(paydayIn(PlainMonth.next(m).unwrap(), p)).toBeGreaterThan(d);
      }),
    );
  });
});

describe("settlementTargetDate（精算目安日。要件 §5.4、schema §3.1.1）", () => {
  it("例：給料日 25 日・N=3 で 12 月 27 日に精算を終えたら、次の目安日は 1 月 28 日", () => {
    expect(settlementTargetDate(date(2026, 12, 27), payday(25), offset(3)).map(iso)).toEqual(
      Result.ok("2027-01-28"),
    );
  });

  it("給料日の当日に始まったサイクルの目安日は、翌月の給料日から数える", () => {
    expect(settlementTargetDate(date(2026, 12, 25), payday(25), offset(0)).map(iso)).toEqual(
      Result.ok("2027-01-25"),
    );
    expect(nextPaydayAfter(date(2026, 12, 24), payday(25)).map(iso)).toEqual(
      Result.ok("2026-12-25"),
    );
  });

  it("範囲の端：1900 年 1 月でも、当月の給料日がまだなら求められる（前月を経由しない）", () => {
    expect(nextPaydayAfter(date(1900, 1, 1), payday(25)).map(iso)).toEqual(Result.ok("1900-01-25"));
    expect(settlementTargetDate(date(1900, 1, 1), payday(25), offset(0)).map(iso)).toEqual(
      Result.ok("1900-01-25"),
    );
    expect(nextPaydayAfter(date(1900, 1, 25), payday(25)).map(iso)).toEqual(
      Result.ok("1900-02-25"),
    );
  });

  it("範囲の端：次の給料日や目安日が 9999-12-31 を超えるなら失敗する", () => {
    expect(nextPaydayAfter(date(9999, 12, 25), payday(25))).toEqual(outOfRange);
    expect(nextPaydayAfter(date(9999, 12, 24), payday(25)).map(iso)).toEqual(
      Result.ok("9999-12-25"),
    );
    expect(settlementTargetDate(date(9999, 12, 24), payday(25), offset(6)).map(iso)).toEqual(
      Result.ok("9999-12-31"),
    );
    expect(settlementTargetDate(date(9999, 12, 24), payday(25), offset(7))).toEqual(outOfRange);
  });

  it("どの日に精算しても、目安日は前回精算日より後で、次の給料日を追い越さない（N は 0〜27）", () => {
    fc.assert(
      fc.property(arbDate, arbPayday, arbOffset, (start, p, n) => {
        const target = settlementTargetDate(start, p, n).unwrap();
        const firstPayday = nextPaydayAfter(start, p).unwrap();
        const following = nextPaydayAfter(firstPayday, p).unwrap();
        expect(target).toBeGreaterThan(start);
        expect(target).toBeGreaterThanOrEqual(firstPayday);
        expect(target).toBeLessThan(following);
        expect(PlainDate.daysBetween(firstPayday, target)).toBe(n);
      }),
    );
  });
});

describe("samePayPeriod（開始日当日は数えず、次の給料日は当日を含む）", () => {
  it("月末丸め・開始日と同じ給料日・暦の上限", () => {
    expect(samePayPeriod(date(2026, 1, 31), date(2026, 2, 27), payday(31))).toBe(true);
    expect(samePayPeriod(date(2026, 1, 31), date(2026, 2, 28), payday(31))).toBe(false);
    expect(samePayPeriod(date(9999, 12, 30), date(9999, 12, 31), payday(31))).toBe(false);
    expect(samePayPeriod(date(9999, 12, 31), date(9999, 12, 31), payday(31))).toBe(true);
  });
});

describe("dayIn（給料日と引き落とし日。無い日は月末日）", () => {
  it("例：31 日は 2 月なら月末日、12 月ならそのまま", () => {
    expect(iso(dayIn(month(2027, 2), payday(31)))).toBe("2027-02-28");
    expect(iso(dayIn(month(2028, 2), payday(30)))).toBe("2028-02-29");
    expect(iso(dayIn(month(2026, 12), payday(31)))).toBe("2026-12-31");
    expect(iso(dayIn(month(2026, 12), payday(1)))).toBe("2026-12-01");
  });

  it("結果は必ずその月の中にあり、その日が月にあればその日になる", () => {
    fc.assert(
      fc.property(arbDate, arbPayday, (d, day) => {
        const m = PlainMonth.of(d);
        const result = dayIn(m, day);
        expect(PlainMonth.of(result)).toEqual(m);
        expect(PlainDate.day(result)).toBe(Math.min(day, PlainDate.daysInMonth(m)));
        expect(paydayIn(m, day)).toBe(result);
      }),
    );
  });
});
