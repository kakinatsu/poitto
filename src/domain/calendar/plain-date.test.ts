import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "./instant";
import { PlainDate } from "./plain-date";

const MS_PER_DAY = 86_400_000;
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();

// 2000-01-01〜2099-12-31 の範囲の日付
const MIN = date(2000, 1, 1);
const MAX = date(2099, 12, 31);
const arbDate = fc.integer({ min: MIN, max: MAX }).map((n) => PlainDate.addDays(MIN, n - MIN));

describe("PlainDate.of", () => {
  it("実在する日付は Date.UTC の日数と一致する", () => {
    fc.assert(
      fc.property(
        fc.date({
          min: new Date(Date.UTC(2000, 0, 1)),
          max: new Date(Date.UTC(2099, 11, 31)),
          noInvalidDate: true,
        }),
        (d) => {
          const y = d.getUTCFullYear();
          const m = d.getUTCMonth() + 1;
          const day = d.getUTCDate();
          expect(PlainDate.of(y, m, day)).toEqual(Result.ok(Date.UTC(y, m - 1, day) / MS_PER_DAY));
        },
      ),
    );
  });

  it("実在しない日付を拒む", () => {
    for (const [y, m, d] of [
      [2026, 2, 29],
      [2026, 2, 30],
      [2026, 4, 31],
      [2026, 13, 1],
      [2026, 0, 1],
      [2026, 1, 0],
      [2026, 1, 32],
      [2026.5, 1, 1],
      [2026, 1.5, 1],
      [2026, 1, 1.5],
      [50, 1, 1],
    ] as const) {
      expect(PlainDate.of(y, m, d)).toEqual(
        Result.err({ type: "InvalidDate", year: y, month: m, day: d }),
      );
    }
  });

  it("うるう年の 2 月 29 日は作れる", () => {
    expect(PlainDate.toIsoString(date(2028, 2, 29))).toBe("2028-02-29");
  });

  it("年・月・日を取り出せる", () => {
    const d = date(2026, 12, 5);
    expect([PlainDate.year(d), PlainDate.month(d), PlainDate.day(d)]).toEqual([2026, 12, 5]);
    expect(PlainDate.toIsoString(d)).toBe("2026-12-05");
  });
});

describe("PlainDate.fromInstant（JST の日付。要件 §6 タイムゾーン）", () => {
  it("UTC 14:59 は同じ日、UTC 15:00 は翌日になる", () => {
    const at = (iso: string) => PlainDate.fromInstant(Instant.of(Date.parse(iso)).unwrap());
    expect(PlainDate.toIsoString(at("2026-12-04T14:59:59.999Z"))).toBe("2026-12-04");
    expect(PlainDate.toIsoString(at("2026-12-04T15:00:00.000Z"))).toBe("2026-12-05");
  });

  it("どの時刻でも、9 時間足した UTC の日付と一致する", () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2099, 11, 31) }), (ms) => {
        const shifted = new Date(ms + 9 * 3_600_000);
        const d = PlainDate.fromInstant(Instant.of(ms).unwrap());
        expect([PlainDate.year(d), PlainDate.month(d), PlainDate.day(d)]).toEqual([
          shifted.getUTCFullYear(),
          shifted.getUTCMonth() + 1,
          shifted.getUTCDate(),
        ]);
      }),
    );
  });
});

describe("日数の計算", () => {
  it("daysBetween(d, addDays(d, n)) = n", () => {
    fc.assert(
      fc.property(arbDate, fc.integer({ min: -1000, max: 1000 }), (d, n) => {
        expect(PlainDate.daysBetween(d, PlainDate.addDays(d, n))).toBe(n);
      }),
    );
  });

  it("月の日数は、翌月の 0 日（Date.UTC）と一致する", () => {
    expect(PlainDate.daysInMonth(2026, 2)).toBe(28);
    expect(PlainDate.daysInMonth(2028, 2)).toBe(29);
    expect(PlainDate.daysInMonth(2026, 4)).toBe(30);
    expect(PlainDate.daysInMonth(2026, 12)).toBe(31);
  });

  it("月の 1 日", () => {
    expect(PlainDate.toIsoString(PlainDate.firstDayOfMonth(2026, 3))).toBe("2026-03-01");
  });

  it("daysUntil：今日は含めない。当日と過ぎた日は reached（domain-design §9）", () => {
    const today = date(2026, 12, 7);
    expect(PlainDate.daysUntil(today, date(2026, 12, 10))).toEqual({ kind: "ahead", days: 3 });
    expect(PlainDate.daysUntil(today, date(2026, 12, 8))).toEqual({ kind: "ahead", days: 1 });
    expect(PlainDate.daysUntil(today, today)).toEqual({ kind: "reached" });
    expect(PlainDate.daysUntil(today, date(2026, 12, 6))).toEqual({ kind: "reached" });
  });
});

describe("曜日と週の始まり（今週は月〜日。要件 §5.1）", () => {
  it("曜日は Date.getUTCDay と一致する（1 が月曜、7 が日曜）", () => {
    fc.assert(
      fc.property(arbDate, (d) => {
        const utcDay = new Date(d * MS_PER_DAY).getUTCDay();
        expect(PlainDate.dayOfWeek(d)).toBe(utcDay === 0 ? 7 : utcDay);
      }),
    );
  });

  it("1970 年より前の日付でも曜日を求められる", () => {
    // 1969-12-29 は月曜日
    expect(PlainDate.dayOfWeek(PlainDate.addDays(date(1970, 1, 1), -3))).toBe(1);
  });

  it("週の始まりは月曜日で、元の日付との差は 0〜6 日", () => {
    fc.assert(
      fc.property(arbDate, (d) => {
        const start = PlainDate.weekStart(d);
        expect(PlainDate.dayOfWeek(start)).toBe(1);
        const diff = PlainDate.daysBetween(start, d);
        expect(diff).toBeGreaterThanOrEqual(0);
        expect(diff).toBeLessThanOrEqual(6);
      }),
    );
  });

  it("例：2026-12-05（土）の週は 2026-11-30（月）から", () => {
    const d = date(2026, 12, 5);
    expect(PlainDate.dayOfWeek(d)).toBe(6);
    expect(PlainDate.toIsoString(PlainDate.weekStart(d))).toBe("2026-11-30");
    expect(PlainDate.weekStart(date(2026, 11, 30))).toBe(date(2026, 11, 30));
    expect(PlainDate.toIsoString(PlainDate.weekStart(date(2026, 12, 6)))).toBe("2026-11-30");
  });
});

describe("Instant.of", () => {
  it("安全な整数を受け入れ、それ以外を拒む", () => {
    expect(Instant.of(0)).toEqual(Result.ok(0));
    expect(Instant.of(1.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 1.5 }));
    const r = Instant.of(-0);
    expect(r.isOk() && Object.is(r.value, 0)).toBe(true);
  });
});
