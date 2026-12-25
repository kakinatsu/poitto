import { describe, expect, test } from "vitest";
import { formatDate, formatSettlementTitle, formatShortDate, parseDayOfMonth } from "./date";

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
