import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { formatRatioPercent, parseRatioPercent } from "./ratio";

describe("formatRatioPercent", () => {
  test.each([
    [0, "0%"],
    [-0, "0%"],
    [1, "0.01%"],
    [5, "0.05%"],
    [50, "0.5%"],
    [1205, "12.05%"],
    [1250, "12.5%"],
    [3000, "30%"],
    [10_000, "100%"],
  ])("%d → %s", (bp, text) => {
    expect(formatRatioPercent(bp)).toBe(text);
  });

  test.each([-1, 10_001, 1.5, Number.NaN])("範囲外・非整数 %s は例外", (bp) => {
    expect(() => formatRatioPercent(bp)).toThrow("比率（bp）の範囲外です");
  });
});

describe("parseRatioPercent", () => {
  test.each([
    ["0", 0],
    ["0%", 0],
    [" 30 % ", 3000],
    ["３０％", 3000],
    ["12.5", 1250],
    ["12.05%", 1205],
    ["１２．５％", 1250],
    ["0.05", 5],
    ["19.99", 1999],
    ["100", 10_000],
    ["100.00%", 10_000],
  ])("%j → %d", (text, bp) => {
    expect(parseRatioPercent(text)).toEqual({ ok: true, value: bp });
  });

  test.each(["", " ", "%", "-1", "100.01", "150", "12.345", "12.", ".5", "abc", "12%3", "1000"])(
    "%j は読めない",
    (text) => {
      expect(parseRatioPercent(text)).toEqual({ ok: false });
    },
  );

  test("0〜10000 のすべての bp で format と parse が往復する", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), (bp) => {
        expect(parseRatioPercent(formatRatioPercent(bp))).toEqual({ ok: true, value: bp });
      }),
    );
  });
});
