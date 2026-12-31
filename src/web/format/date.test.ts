import { describe, expect, test } from "vitest";
import {
  formatDate,
  formatFullDate,
  formatSettlementTitle,
  formatShortDate,
  isoDateYearMonth,
  parseDayOfMonth,
  parseIntervalMonths,
} from "./date";

describe("formatDate", () => {
  test.each([
    ["2026-12-25", "12月25日(金)"],
    ["2026-01-04", "1月4日(日)"],
    ["2024-02-29", "2月29日(木)"],
    ["2026-12-26", "12月26日(土)"],
  ])("%s → %s", (iso, text) => {
    expect(formatDate(iso)).toBe(text);
  });

  test("暦日の形でなければ例外", () => {
    expect(() => formatDate("2026/12/25")).toThrow("暦日の形ではありません");
  });
});

describe("formatShortDate", () => {
  test.each([
    ["2026-12-28", "12/28"],
    ["2026-01-04", "1/4"],
    ["2024-02-29", "2/29"],
  ])("%s → %s", (iso, text) => {
    expect(formatShortDate(iso)).toBe(text);
  });

  test("暦日の形でなければ例外", () => {
    expect(() => formatShortDate("2026-12")).toThrow("暦日の形ではありません");
  });
});

describe("formatFullDate", () => {
  test.each([
    ["2027-01-20", "2027年1月20日"],
    ["2026-12-05", "2026年12月5日"],
    ["2024-02-29", "2024年2月29日"],
  ])("%s → %s", (iso, text) => {
    expect(formatFullDate(iso)).toBe(text);
  });

  test("暦日の形でなければ例外", () => {
    expect(() => formatFullDate("2027/01/20")).toThrow("暦日の形ではありません");
  });
});

describe("isoDateYearMonth", () => {
  test.each([
    ["2026-12-10", { year: 2026, month: 12 }],
    ["2027-01-01", { year: 2027, month: 1 }],
  ])("%s → %j", (iso, expected) => {
    expect(isoDateYearMonth(iso)).toEqual(expected);
  });

  test("暦日の形でなければ例外", () => {
    expect(() => isoDateYearMonth("invalid")).toThrow("暦日の形ではありません");
  });
});

describe("parseDayOfMonth", () => {
  test.each([
    ["1", 1],
    ["25", 25],
    [" 25日 ", 25],
    ["２５", 25],
    ["31", 31],
    ["05", 5],
  ])("%j → %d", (text, day) => {
    expect(parseDayOfMonth(text)).toBe(day);
  });

  test.each(["", "0", "32", "100", "1.5", "-1", "日"])("%j は null", (text) => {
    expect(parseDayOfMonth(text)).toBeNull();
  });
});

describe("parseIntervalMonths", () => {
  test.each([
    ["2", 2],
    ["60", 60],
    ["05", 5],
    [" 5か月ごと ", 5],
    ["12ヶ月ごと", 12],
    ["３か月", 3],
    ["２４ヶ月", 24],
    [" ５ か月ごと ", 5],
  ])("%j → %d", (text, months) => {
    expect(parseIntervalMonths(text)).toBe(months);
  });

  test.each(["", "0", "1", "61", "100", "2.5", "-2", "か月ごと", "5年"])("%j は null", (text) => {
    expect(parseIntervalMonths(text)).toBeNull();
  });
});

describe("formatSettlementTitle", () => {
  test.each([
    [{ year: 2026, month: 12 }, "2026-12-27T15:00:00.000Z", "2026年12月分（12月28日確定）"],
    // 給料月と確定日の年がずれる（12 月分を 1 月に確定）
    [{ year: 2026, month: 12 }, "2027-01-04T01:00:00.000Z", "2026年12月分（1月4日確定）"],
    [null, "2026-12-27T15:00:00.000Z", "2026年12月28日確定の精算"],
    // JST の日付で示す（日・年をまたぐ時刻、うるう日、UTC 以外の時差）
    [null, "2026-12-27T03:00:00.000Z", "2026年12月27日確定の精算"],
    [null, "2026-12-31T15:00:00.000Z", "2027年1月1日確定の精算"],
    [null, "2024-02-28T15:30:00.000Z", "2024年2月29日確定の精算"],
    [null, "2026-12-28T00:30:00+09:00", "2026年12月28日確定の精算"],
  ])("%j・%s → %s", (payMonth, completedAt, text) => {
    expect(formatSettlementTitle(payMonth, completedAt)).toBe(text);
  });

  test.each(["2026-12-27", "invalid", "", "2026-99-99T00:00:00.000Z"])(
    "確定日 %j は日時の形でなければ例外",
    (completedAt) => {
      expect(() => formatSettlementTitle(null, completedAt)).toThrow("日時の形ではありません");
    },
  );
});
