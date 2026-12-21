import { describe, expect, it } from "vitest";
import {
  dayOfMonth,
  dayOfMonthParam,
  instant,
  month,
  offsetDays,
  PLAIN_DATE_MIN,
  plainDate,
  plainMonth,
  year,
} from "./calendar";

describe("plainDate（JST の暦日）", () => {
  it.each(["1900-01-01", "1999-12-31", "2000-02-29", "2024-02-29", "2026-12-06", "9999-12-31"])(
    "%s を受け付ける",
    (s) => {
      expect(plainDate.parse(s)).toBe(s);
    },
  );
  it.each([
    "1899-12-31",
    "0001-01-01",
    "1800-01-01",
    "2023-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-1-01",
    "2026-12-6",
    "2026/12/06",
    "2026-12-06T00:00:00Z",
    "20261206",
    "",
  ])("%j を拒む", (s) => {
    expect(plainDate.safeParse(s).success).toBe(false);
  });
  it("下限は 1900-01-01（domain の PlainDate と同じ）", () => {
    expect(PLAIN_DATE_MIN).toBe("1900-01-01");
  });
  it("数を拒む", () => {
    expect(plainDate.safeParse(20261206).success).toBe(false);
  });
});

describe("instant（応答の時刻）", () => {
  it("UTC の ISO 8601 を受け付け、日付だけの文字列を拒む", () => {
    expect(instant.safeParse("2026-12-06T16:48:16Z").success).toBe(true);
    expect(instant.safeParse("2026-12-06T16:48:16.123Z").success).toBe(true);
    expect(instant.safeParse("2026-12-06").success).toBe(false);
  });
});

describe("暦の整数と年月", () => {
  it("dayOfMonthParam は 1〜31 の 10 進の文字列だけを数値にする", () => {
    expect(dayOfMonthParam.parse("1")).toBe(1);
    expect(dayOfMonthParam.parse("9")).toBe(9);
    expect(dayOfMonthParam.parse("10")).toBe(10);
    expect(dayOfMonthParam.parse("31")).toBe(31);
    for (const s of ["0", "32", "99", "01", "025", "2.5e1", " 25", "25 ", "25日", "", "a1", "1a"]) {
      expect(dayOfMonthParam.safeParse(s).success, s).toBe(false);
    }
  });
  it("dayOfMonth は 1〜31", () => {
    expect(dayOfMonth.safeParse(1).success).toBe(true);
    expect(dayOfMonth.safeParse(31).success).toBe(true);
    expect(dayOfMonth.safeParse(0).success).toBe(false);
    expect(dayOfMonth.safeParse(32).success).toBe(false);
    expect(dayOfMonth.safeParse(1.5).success).toBe(false);
  });
  it("offsetDays は 0〜27", () => {
    expect(offsetDays.safeParse(0).success).toBe(true);
    expect(offsetDays.safeParse(27).success).toBe(true);
    expect(offsetDays.safeParse(-1).success).toBe(false);
    expect(offsetDays.safeParse(28).success).toBe(false);
    expect(offsetDays.safeParse(0.5).success).toBe(false);
  });
  it("month は 1〜12", () => {
    expect(month.safeParse(1).success).toBe(true);
    expect(month.safeParse(12).success).toBe(true);
    expect(month.safeParse(0).success).toBe(false);
    expect(month.safeParse(13).success).toBe(false);
    expect(month.safeParse(1.5).success).toBe(false);
  });
  it("year は 1900〜9999、plainMonth は { year, month }", () => {
    expect(year.safeParse(1900).success).toBe(true);
    expect(year.safeParse(9999).success).toBe(true);
    expect(year.safeParse(1899).success).toBe(false);
    expect(year.safeParse(10_000).success).toBe(false);
    expect(year.safeParse(1900.5).success).toBe(false);
    expect(plainMonth.parse({ year: 2026, month: 12 })).toEqual({ year: 2026, month: 12 });
    expect(plainMonth.safeParse({ year: 1899, month: 12 }).success).toBe(false);
    expect(plainMonth.safeParse({ year: 2026, month: 13 }).success).toBe(false);
    expect(plainMonth.safeParse({ year: 2026 }).success).toBe(false);
    expect(plainMonth.safeParse({ year: 2026, month: 12, day: 1 }).success).toBe(false);
  });
});
