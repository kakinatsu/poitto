import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RatioBp } from "./ratio-bp";
import { type NonNegativeYen, Yen } from "./yen";

const notSafeIntegers = fc.oneof(
  fc.double({ noInteger: true }),
  fc.constantFrom(
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER - 1,
  ),
);

const yen = (n: number): Yen => Yen.of(n).unwrap();
const nonNegative = (n: number): NonNegativeYen => Yen.nonNegative(n).unwrap();
const ratio = (n: number): RatioBp => RatioBp.of(n).unwrap();

describe("Yen.of（符号付きの円）", () => {
  it("安全な整数を必ず受け入れる", () => {
    fc.assert(
      fc.property(fc.maxSafeInteger(), (n) => {
        expect(Yen.of(n)).toEqual(Result.ok(n));
      }),
    );
  });

  it("安全な整数でない値（小数・NaN・無限大・範囲外）を必ず拒む", () => {
    fc.assert(
      fc.property(notSafeIntegers, (n) => {
        expect(Yen.of(n)).toEqual(Result.err({ type: "NotSafeInteger", value: n }));
      }),
    );
  });

  it("-0 は 0 にそろえる", () => {
    const r = Yen.of(-0);
    expect(r.isOk() && Object.is(r.value, 0)).toBe(true);
  });
});

describe("Yen.nonNegative・Yen.positive", () => {
  it("0 以上の円は 0 を受け入れ、-1 を拒む", () => {
    expect(Yen.nonNegative(0)).toEqual(Result.ok(0));
    expect(Yen.nonNegative(-1)).toEqual(Result.err({ type: "Negative", value: -1 }));
  });

  it("1 以上の円は 1 を受け入れ、0 を拒む", () => {
    expect(Yen.positive(1)).toEqual(Result.ok(1));
    expect(Yen.positive(0)).toEqual(Result.err({ type: "NotPositive", value: 0 }));
  });

  it("計算の途中の値には上限を課さない", () => {
    expect(Yen.nonNegative(Number.MAX_SAFE_INTEGER)).toEqual(Result.ok(Number.MAX_SAFE_INTEGER));
    expect(Yen.positive(Number.MAX_SAFE_INTEGER)).toEqual(Result.ok(Number.MAX_SAFE_INTEGER));
  });

  it("小数は符号の検査より先に拒む", () => {
    expect(Yen.nonNegative(-0.5)).toEqual(Result.err({ type: "NotSafeInteger", value: -0.5 }));
    expect(Yen.positive(0.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 0.5 }));
  });
});

describe("Yen.input（利用者の入力。要件 §6 金額の制約）", () => {
  it("0 以上の入力は、0〜1億円を必ず受け入れる", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000_000 }), (n) => {
        expect(Yen.input.nonNegative(n)).toEqual(Result.ok(n));
      }),
    );
  });

  it("1 以上の入力は、1〜1億円を必ず受け入れる", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000_000 }), (n) => {
        expect(Yen.input.positive(n)).toEqual(Result.ok(n));
      }),
    );
  });

  it("境界：ちょうど 1億円は受け入れる", () => {
    expect(Yen.input.nonNegative(100_000_000)).toEqual(Result.ok(100_000_000));
    expect(Yen.input.positive(100_000_000)).toEqual(Result.ok(100_000_000));
  });

  it("1億円を超える入力を拒む", () => {
    const above = { type: "AboveInputLimit", value: 100_000_001, limit: 100_000_000 };
    expect(Yen.input.nonNegative(100_000_001)).toEqual(Result.err(above));
    expect(Yen.input.positive(100_000_001)).toEqual(Result.err(above));
    expect(Yen.inputLimit).toBe(100_000_000);
  });

  it("下限を下回る入力と、小数の入力を拒む", () => {
    expect(Yen.input.nonNegative(-1)).toEqual(Result.err({ type: "Negative", value: -1 }));
    expect(Yen.input.positive(0)).toEqual(Result.err({ type: "NotPositive", value: 0 }));
    expect(Yen.input.nonNegative(1.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 1.5 }));
    expect(Yen.input.positive(1.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 1.5 }));
  });
});

const MAX = Number.MAX_SAFE_INTEGER;
const MIN = Number.MIN_SAFE_INTEGER;
const outOfSafeRange = (operation: "add" | "sub") =>
  Result.err({ type: "OutOfSafeRange", operation });

describe("円の演算", () => {
  it("足し算・引き算・符号の反転", () => {
    expect(Yen.add(yen(30_000), yen(-2_000))).toEqual(Result.ok(28_000));
    expect(Yen.sub(yen(30_000), yen(32_000))).toEqual(Result.ok(-2_000));
    expect(Yen.negate(yen(15_000))).toBe(-15_000);
    expect(Object.is(Yen.negate(yen(0)), 0)).toBe(true);
    expect(Yen.negate(yen(MIN))).toBe(MAX);
  });

  it("合計は、空なら 0、そうでなければ各値の和", () => {
    expect(Yen.sum([])).toEqual(Result.ok(0));
    expect(Yen.sum([yen(1), yen(-2), yen(30)])).toEqual(Result.ok(29));
    expect(Yen.sumNonNegative([])).toEqual(Result.ok(0));
    expect(Yen.sumNonNegative([nonNegative(150_000), nonNegative(417)])).toEqual(
      Result.ok(150_417),
    );
    expect(Yen.addNonNegative(nonNegative(1), nonNegative(2))).toEqual(Result.ok(3));
    expect(Yen.zero).toBe(0);
  });
});

describe("円の演算の上下限（結果が安全な整数でなければ失敗する）", () => {
  it("足し算：上限ちょうどは成功、1 円でも超えれば失敗", () => {
    expect(Yen.add(yen(MAX - 1), yen(1))).toEqual(Result.ok(MAX));
    expect(Yen.add(yen(MAX), yen(1))).toEqual(outOfSafeRange("add"));
    // レビューで再現した例：真の和 9007199254740993 は浮動小数点では 9007199254740992 に丸まる
    expect(Yen.add(yen(MAX), yen(2))).toEqual(outOfSafeRange("add"));
    expect(Yen.add(yen(MAX), yen(MAX))).toEqual(outOfSafeRange("add"));
  });

  it("足し算：下限ちょうどは成功、1 円でも下回れば失敗", () => {
    expect(Yen.add(yen(MIN + 1), yen(-1))).toEqual(Result.ok(MIN));
    expect(Yen.add(yen(MIN), yen(-1))).toEqual(outOfSafeRange("add"));
    expect(Yen.add(yen(MIN), yen(MIN))).toEqual(outOfSafeRange("add"));
  });

  it("引き算：上下限ちょうどは成功、超えれば失敗", () => {
    expect(Yen.sub(yen(MAX - 1), yen(-1))).toEqual(Result.ok(MAX));
    expect(Yen.sub(yen(MAX), yen(-1))).toEqual(outOfSafeRange("sub"));
    expect(Yen.sub(yen(MIN + 1), yen(1))).toEqual(Result.ok(MIN));
    expect(Yen.sub(yen(MIN), yen(1))).toEqual(outOfSafeRange("sub"));
    expect(Yen.sub(yen(MAX), yen(MIN))).toEqual(outOfSafeRange("sub"));
  });

  it("0 以上の足し算：上限ちょうどは成功、超えれば失敗", () => {
    expect(Yen.addNonNegative(nonNegative(MAX - 1), nonNegative(1))).toEqual(Result.ok(MAX));
    expect(Yen.addNonNegative(nonNegative(MAX), nonNegative(1))).toEqual(outOfSafeRange("add"));
  });

  it("合計：上下限ちょうどは成功、途中の和が超えれば、後の値で戻っても失敗", () => {
    expect(Yen.sum([yen(MAX - 1), yen(1)])).toEqual(Result.ok(MAX));
    expect(Yen.sum([yen(MIN + 1), yen(-1)])).toEqual(Result.ok(MIN));
    expect(Yen.sum([yen(MAX), yen(1)])).toEqual(outOfSafeRange("add"));
    expect(Yen.sum([yen(MIN), yen(-1)])).toEqual(outOfSafeRange("add"));
    expect(Yen.sum([yen(MAX), yen(1), yen(-1)])).toEqual(outOfSafeRange("add"));
    expect(Yen.sumNonNegative([nonNegative(MAX - 1), nonNegative(1)])).toEqual(Result.ok(MAX));
    expect(Yen.sumNonNegative([nonNegative(MAX), nonNegative(0), nonNegative(1)])).toEqual(
      outOfSafeRange("add"),
    );
  });

  it("どんな安全な整数の組でも、成功するのは真の和・差が安全な整数のときだけで、値は真の値と一致する", () => {
    const safe = fc.integer({ min: MIN, max: MAX });
    const isSafe = (n: bigint): boolean => n >= BigInt(MIN) && n <= BigInt(MAX);
    fc.assert(
      fc.property(safe, safe, (a, b) => {
        const exactSum = BigInt(a) + BigInt(b);
        const exactDiff = BigInt(a) - BigInt(b);
        expect(Yen.add(yen(a), yen(b))).toEqual(
          isSafe(exactSum) ? Result.ok(Number(exactSum)) : outOfSafeRange("add"),
        );
        expect(Yen.sub(yen(a), yen(b))).toEqual(
          isSafe(exactDiff) ? Result.ok(Number(exactDiff)) : outOfSafeRange("sub"),
        );
      }),
    );
  });
});

describe("Yen.floorMulBp（比率配分の 1 円未満切り捨て。要件 §6 端数処理ルール）", () => {
  it("例2：floor(39,583 × 30%) = 11,874", () => {
    expect(Yen.floorMulBp(nonNegative(39_583), ratio(3_000))).toBe(11_874);
  });

  it("10000 で割り切れる額と、比率の端", () => {
    expect(Yen.floorMulBp(nonNegative(60_000), ratio(3_000))).toBe(18_000);
    expect(Yen.floorMulBp(nonNegative(9_999), ratio(10_000))).toBe(9_999);
    expect(Yen.floorMulBp(nonNegative(9_999), ratio(0))).toBe(0);
    expect(Yen.floorMulBp(nonNegative(9_999), ratio(1))).toBe(0);
  });

  it("どんな額と比率でも、整数の厳密な計算 floor(a × r ÷ 10000) と一致し、0 以上 a 以下になる", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
        fc.integer({ min: 0, max: 10_000 }),
        (a, r) => {
          const actual = Yen.floorMulBp(nonNegative(a), ratio(r));
          expect(actual).toBe(Number((BigInt(a) * BigInt(r)) / 10_000n));
          expect(actual).toBeGreaterThanOrEqual(0);
          expect(actual).toBeLessThanOrEqual(a);
        },
      ),
    );
  });
});

describe("符号の分類・分割・割り算", () => {
  it("classify：正・0・負を分け、負は絶対値を持つ", () => {
    expect(Yen.classify(yen(5))).toEqual({ kind: "positive", value: 5 });
    expect(Yen.classify(yen(0))).toEqual({ kind: "zero" });
    expect(Yen.classify(yen(-5))).toEqual({ kind: "negative", magnitude: 5 });
  });

  it("splitAt：part は total で頭打ちになり、part + rest = total", () => {
    expect(Yen.splitAt(nonNegative(100), nonNegative(30))).toEqual({ part: 30, rest: 70 });
    expect(Yen.splitAt(nonNegative(100), nonNegative(130))).toEqual({ part: 100, rest: 0 });
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 0, max: 1e12 }), (t, p) => {
        const s = Yen.splitAt(nonNegative(t), nonNegative(p));
        expect(s.part + s.rest).toBe(t);
        expect(s.part).toBe(Math.min(t, p));
      }),
    );
  });

  it("ceilDivBy12：12 の倍数はそのまま、それ以外は切り上げ", () => {
    expect(Yen.ceilDivBy12(Yen.positive(24).unwrap())).toBe(2);
    expect(Yen.ceilDivBy12(Yen.positive(25).unwrap())).toBe(3);
  });
});
