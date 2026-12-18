import { describe, expect, test } from "vitest";
import {
  estimateFirstCyclePeriod,
  formatDate,
  formatInstantDate,
  formatSettlementTitle,
  formatShortDate,
  parseDayOfMonth,
  parseHttpDateToJstDate,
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

describe("formatInstantDate", () => {
  test.each([
    ["2026-12-27T03:00:00.000Z", "2026年12月27日(日)"],
    ["2026-12-27T15:00:00.000Z", "2026年12月28日(月)"],
    ["2026-12-31T15:00:00.000Z", "2027年1月1日(金)"],
    ["2024-02-28T15:30:00.000Z", "2024年2月29日(木)"],
    ["2026-12-28T00:30:00+09:00", "2026年12月28日(月)"],
  ])("%s → %s", (iso, text) => {
    expect(formatInstantDate(iso)).toBe(text);
  });

  test.each(["2026-12-27", "invalid", "", "2026-99-99T00:00:00.000Z"])(
    "%j は日時の形でなければ例外",
    (text) => {
      expect(() => formatInstantDate(text)).toThrow("日時の形ではありません");
    },
  );
});

describe("parseHttpDateToJstDate", () => {
  test.each([
    ["Thu, 10 Dec 2026 03:00:00 GMT", "2026-12-10"],
    ["Thu, 10 Dec 2026 15:00:00 GMT", "2026-12-11"],
    ["Thu, 31 Dec 2026 15:00:00 GMT", "2027-01-01"],
  ])("%s → %s", (httpDate, expected) => {
    expect(parseHttpDateToJstDate(httpDate)).toBe(expected);
  });

  test.each(["", "invalid"])("%j は null", (httpDate) => {
    expect(parseHttpDateToJstDate(httpDate)).toBeNull();
  });
});

describe("estimateFirstCyclePeriod", () => {
  test.each([
    ["2026-12-10", 25, 18, "2026-12-28"],
    ["2026-12-25", 25, 34, "2027-01-28"],
    ["2026-03-26", 25, 33, "2026-04-28"],
    ["2026-01-31", 31, 31, "2026-03-03"],
    ["2026-02-15", 31, 16, "2026-03-03"],
    ["2024-01-31", 31, 32, "2024-03-03"],
  ])("today=%s, payday=%d → days=%d, targetDate=%s", (todayIso, payday, days, targetDate) => {
    expect(estimateFirstCyclePeriod(todayIso, payday)).toEqual({ days, targetDate });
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

describe("formatSettlementTitle", () => {
  test.each([
    [{ year: 2026, month: 12 }, "2026-12-27T15:00:00.000Z", "2026年12月分（12月28日確定）"],
    // 給料月と確定日の年がずれる（12 月分を 1 月に確定）
    [{ year: 2026, month: 12 }, "2027-01-04T01:00:00.000Z", "2026年12月分（1月4日確定）"],
    [null, "2026-12-27T15:00:00.000Z", "2026年12月28日確定の精算"],
  ])("%j・%s → %s", (payMonth, completedAt, text) => {
    expect(formatSettlementTitle(payMonth, completedAt)).toBe(text);
  });

  test("確定日が日時の形でなければ例外", () => {
    expect(() => formatSettlementTitle(null, "2026-12-27")).toThrow("日時の形ではありません");
  });
});
