import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  boundedAmount,
  INPUT_AMOUNT_LIMIT,
  nonNegativeAmount,
  nonNegativeInputAmount,
  positiveAmount,
  positiveInputAmount,
  signedAmount,
  TOTAL_AMOUNT_LIMIT,
} from "./amount";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) =>
  schema.safeParse(v).success;

// 整数でない値・数でない値は、どの金額でも拒む（coding-guide §7 段階 2 の完了の目安）
const notIntegers: readonly unknown[] = [
  0.5,
  1.5,
  "100",
  "",
  null,
  undefined,
  true,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.MAX_SAFE_INTEGER + 1,
  [],
  {},
];

describe("金額の上限（要件 §6 金額の制約・合計の上限）", () => {
  it("入力の上限は 1億円、合計の上限は 1兆円", () => {
    expect(INPUT_AMOUNT_LIMIT).toBe(100_000_000);
    expect(TOTAL_AMOUNT_LIMIT).toBe(1_000_000_000_000);
  });
});

describe("positiveInputAmount（1 以上の入力金額）", () => {
  it("1 と 1億円を受け付け、0 と 1億1円を拒む", () => {
    expect(ok(positiveInputAmount, 1)).toBe(true);
    expect(ok(positiveInputAmount, 100_000_000)).toBe(true);
    expect(ok(positiveInputAmount, 0)).toBe(false);
    expect(ok(positiveInputAmount, -1)).toBe(false);
    expect(ok(positiveInputAmount, 100_000_001)).toBe(false);
  });
  it.each(notIntegers)("整数でない値 %s を拒む", (v) => {
    expect(ok(positiveInputAmount, v)).toBe(false);
  });
  it("性質：1〜1億の整数だけを受け付ける", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e9, max: 1e9 }), (n) => {
        expect(ok(positiveInputAmount, n)).toBe(n >= 1 && n <= 100_000_000);
      }),
    );
  });
});

describe("nonNegativeInputAmount（0 以上の入力金額）", () => {
  it("0 と 1億円を受け付け、-1 と 1億1円を拒む", () => {
    expect(ok(nonNegativeInputAmount, 0)).toBe(true);
    expect(ok(nonNegativeInputAmount, 100_000_000)).toBe(true);
    expect(ok(nonNegativeInputAmount, -1)).toBe(false);
    expect(ok(nonNegativeInputAmount, 100_000_001)).toBe(false);
  });
  it.each(notIntegers)("整数でない値 %s を拒む", (v) => {
    expect(ok(nonNegativeInputAmount, v)).toBe(false);
  });
  it("性質：0〜1億の整数だけを受け付ける", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e9, max: 1e9 }), (n) => {
        expect(ok(nonNegativeInputAmount, n)).toBe(n >= 0 && n <= 100_000_000);
      }),
    );
  });
});

describe("boundedAmount（合計の上限以下の金額・外部払い実績）", () => {
  it("0 と 1兆円を受け付け、-1 と 1兆1円を拒む。1億円を超える値も受け付ける", () => {
    expect(ok(boundedAmount, 0)).toBe(true);
    expect(ok(boundedAmount, 120_000_000)).toBe(true);
    expect(ok(boundedAmount, 1_000_000_000_000)).toBe(true);
    expect(ok(boundedAmount, -1)).toBe(false);
    expect(ok(boundedAmount, 1_000_000_000_001)).toBe(false);
  });
  it.each(notIntegers)("整数でない値 %s を拒む", (v) => {
    expect(ok(boundedAmount, v)).toBe(false);
  });
});

describe("応答の計算結果の金額", () => {
  it("nonNegativeAmount は 0 以上で、合計の上限を超えてもよい", () => {
    expect(ok(nonNegativeAmount, 0)).toBe(true);
    expect(ok(nonNegativeAmount, 7_000_000_000_000)).toBe(true);
    expect(ok(nonNegativeAmount, -1)).toBe(false);
    expect(ok(nonNegativeAmount, 0.5)).toBe(false);
  });
  it("positiveAmount は 1 以上（0 円の振替は無い）", () => {
    expect(ok(positiveAmount, 1)).toBe(true);
    expect(ok(positiveAmount, 7_000_000_000_000)).toBe(true);
    expect(ok(positiveAmount, 0)).toBe(false);
    expect(ok(positiveAmount, 1.5)).toBe(false);
  });
  it("signedAmount は負も受け付け、整数でない値を拒む", () => {
    expect(ok(signedAmount, -7_000_000_000_000)).toBe(true);
    expect(ok(signedAmount, 0)).toBe(true);
    expect(ok(signedAmount, -0.5)).toBe(false);
    expect(ok(signedAmount, "1")).toBe(false);
  });
});
