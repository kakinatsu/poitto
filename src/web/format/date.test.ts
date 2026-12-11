import { describe, expect, test } from "vitest";
import { formatDate, formatShortDate, parseDayOfMonth } from "./date";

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
