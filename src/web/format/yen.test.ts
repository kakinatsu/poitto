import { describe, expect, test } from "vitest";
import { formatPoints, formatSignedYen, formatYen, parseYen } from "./yen";

describe("formatYen", () => {
  test.each([
    [0, "0円"],
    [-0, "0円"],
    [12_345, "12,345円"],
    [-12_345, "-12,345円"],
    [100_000_000, "100,000,000円"],
  ])("%d → %s", (amount, text) => {
    expect(formatYen(amount)).toBe(text);
  });
});

describe("formatSignedYen", () => {
  test.each([
    [0, "0円"],
    [-0, "0円"],
    [1, "+1円"],
    [60_000, "+60,000円"],
    [-1, "-1円"],
    [-15_000, "-15,000円"],
    [100_000_000, "+100,000,000円"],
  ])("%d → %s", (amount, text) => {
    expect(formatSignedYen(amount)).toBe(text);
  });
});

describe("formatPoints", () => {
  test.each([
    [0, "0"],
    [-0, "0"],
    [200, "200"],
    [1_200, "1,200"],
    [100_000_000, "100,000,000"],
  ])("%d → %s", (points, text) => {
    expect(formatPoints(points)).toBe(text);
  });
});

describe("parseYen", () => {
  test.each([
    ["0", 0],
    ["12345", 12_345],
    ["12,345", 12_345],
    [" 12,345円 ", 12_345],
    ["１２，３４５円", 12_345],
    ["100000000", 100_000_000],
    ["999999999999999", 999_999_999_999_999],
  ])("%j → %d", (text, value) => {
    expect(parseYen(text)).toEqual({ ok: true, value });
  });

  test.each(["", " ", "円", "-1", "1.5", "1e3", "abc", "12円34", "1000000000000000"])(
    "%j は読めない",
    (text) => {
      expect(parseYen(text)).toEqual({ ok: false });
    },
  );
});
