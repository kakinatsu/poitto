import fc from "fast-check";
import { expect, it } from "vitest";
import { isWeekday, weekdaysBetween } from "./holidays";
import { PlainDate } from "./plain-date";

const date = (year: number, month: number, day: number) => PlainDate.of(year, month, day).unwrap();
it("内閣府の休日・振替休日と表外年", () => {
  for (const d of [date(2026, 5, 6), date(2026, 9, 22), date(2027, 3, 22)])
    expect(isWeekday(d)).toBe(false);
  expect(isWeekday(date(2029, 1, 1))).toBe(true);
});
it("区間の和は日ごとの判定と一致する", () =>
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 730 }), fc.nat(40), fc.nat(30), (offset, left, right) => {
      const from = PlainDate.addDays(date(2025, 12, 1), offset).unwrap();
      const day = (n: number) => PlainDate.addDays(from, n).unwrap();
      const to = day(left + right);
      const expected = Array.from({ length: left + right + 1 }, (_, i) =>
        Number(isWeekday(day(i))),
      ).reduce((a, b) => a + b, 0);
      expect(weekdaysBetween({ from, to })).toBe(expected);
      expect(
        weekdaysBetween({ from, to: day(left) }) + weekdaysBetween({ from: day(left + 1), to }),
      ).toBe(expected);
    }),
  ));
it("2026・2027年の全日を内閣府の日付一覧と照合する", () => {
  const published = new Set([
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
  ]);
  const start = date(2026, 1, 1);
  for (let i = 0; i < 730; i++) {
    const d = PlainDate.addDays(start, i).unwrap();
    const expected = PlainDate.dayOfWeek(d) <= 5 && !published.has(PlainDate.toIsoString(d));
    expect(isWeekday(d)).toBe(expected);
    expect(weekdaysBetween({ from: d, to: d })).toBe(Number(expected));
  }
});
