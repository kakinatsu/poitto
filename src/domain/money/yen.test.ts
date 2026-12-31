import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IntervalMonths } from "../calendar/month";
import { type DayCount, PlainDate } from "../calendar/plain-date";
import { RatioBp } from "./ratio-bp";
import {
  type BoundedTerms,
  type BoundedYen,
  type NonNegativeYen,
  type PositiveBoundedYen,
  type SignedBoundedYen,
  Yen,
} from "./yen";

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
    expect(Yen.zero).toBe(0);
  });

  it("subNonNegative：0 以上の安全な整数どうしの差は、常に厳密な値と一致し安全な整数に収まる", () => {
    expect(Yen.subNonNegative(nonNegative(40_000), nonNegative(100_000))).toBe(-60_000);
    expect(Object.is(Yen.subNonNegative(nonNegative(0), nonNegative(0)), 0)).toBe(true);
    expect(Yen.subNonNegative(nonNegative(MAX), nonNegative(0))).toBe(MAX);
    expect(Yen.subNonNegative(nonNegative(0), nonNegative(MAX))).toBe(MIN);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX }), fc.integer({ min: 0, max: MAX }), (a, b) => {
        const actual = Yen.subNonNegative(nonNegative(a), nonNegative(b));
        expect(Number.isSafeInteger(actual)).toBe(true);
        expect(BigInt(actual)).toBe(BigInt(a) - BigInt(b));
      }),
    );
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

  it("合計：上下限ちょうどは成功、途中の和が超えれば、後の値で戻っても失敗", () => {
    expect(Yen.sum([yen(MAX - 1), yen(1)])).toEqual(Result.ok(MAX));
    expect(Yen.sum([yen(MIN + 1), yen(-1)])).toEqual(Result.ok(MIN));
    expect(Yen.sum([yen(MAX), yen(1)])).toEqual(outOfSafeRange("add"));
    expect(Yen.sum([yen(MIN), yen(-1)])).toEqual(outOfSafeRange("add"));
    expect(Yen.sum([yen(MAX), yen(1), yen(-1)])).toEqual(outOfSafeRange("add"));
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

describe("合計の上限（1兆円。要件 §6 合計の上限）", () => {
  const L = Yen.totalLimit;
  const bounded = (n: number): BoundedYen => Yen.bounded(n).unwrap();
  const aboveTotal = (value: number) =>
    Result.err({ type: "AboveTotalLimit", value, limit: 1_000_000_000_000 });

  it("上限は 1兆円で、入力の上限（1億円）より大きい", () => {
    expect(L).toBe(1_000_000_000_000);
    expect(Yen.inputLimit).toBeLessThan(L);
  });

  it("Yen.bounded：0〜上限を受け入れ、上限を超える値・負の値・小数を拒む", () => {
    expect(Yen.bounded(0)).toEqual(Result.ok(0));
    expect(Yen.bounded(L)).toEqual(Result.ok(L));
    expect(Yen.bounded(L + 1)).toEqual(aboveTotal(L + 1));
    expect(Yen.bounded(-1)).toEqual(Result.err({ type: "Negative", value: -1 }));
    expect(Yen.bounded(0.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 0.5 }));
  });

  it("Yen.addBounded：和が上限ちょうどなら成功、1 円でも超えれば失敗", () => {
    expect(Yen.addBounded(bounded(L - 1), bounded(1))).toEqual(Result.ok(L));
    expect(Yen.addBounded(bounded(L), bounded(1))).toEqual(aboveTotal(L + 1));
    expect(Yen.addBounded(bounded(L), bounded(L))).toEqual(aboveTotal(2 * L));
  });

  it("Yen.sumBounded：空なら 0。途中で上限を超えたら失敗する", () => {
    expect(Yen.sumBounded([])).toEqual(Result.ok(0));
    expect(Yen.sumBounded([bounded(1), bounded(2), bounded(30)])).toEqual(Result.ok(33));
    expect(Yen.sumBounded([bounded(L - 1), bounded(1)])).toEqual(Result.ok(L));
    expect(Yen.sumBounded([bounded(L), bounded(1), bounded(0)])).toEqual(aboveTotal(L + 1));
  });

  it("Yen.linear：plus の和 − minus の和。項が 7 個ずつ上限ちょうどでも、安全な整数で正しい", () => {
    const max = bounded(L);
    const seven = [max, max, max, max, max, max, max] as const;
    expect(Yen.linear(seven, [])).toBe(7 * L);
    expect(Yen.linear([], seven)).toBe(-7 * L);
    expect(Yen.linear(seven, seven)).toBe(0);
    expect(Yen.linear([bounded(30_000), bounded(2_000)], [bounded(5_000)])).toBe(27_000);
    expect(Object.is(Yen.linear([], []), 0)).toBe(true);
  });

  it("Yen.linear：どんな上限以下の値でも、BigInt の厳密な値と一致する（項は 7 個、0 も含む）", () => {
    const value = fc.integer({ min: 0, max: L });
    const seven = fc.tuple(value, value, value, value, value, value, value);
    const toTerms = ([a, b, c, d, e, f, g]: readonly [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ]): BoundedTerms => [
      bounded(a),
      bounded(b),
      bounded(c),
      bounded(d),
      bounded(e),
      bounded(f),
      bounded(g),
    ];
    fc.assert(
      fc.property(seven, seven, (plus, minus) => {
        const exact =
          plus.reduce((t, v) => t + BigInt(v), 0n) - minus.reduce((t, v) => t + BigInt(v), 0n);
        expect(Yen.linear(toTerms(plus), toTerms(minus))).toBe(Number(exact));
      }),
    );
  });

  it("入力から作った値は、合計の上限以下の型になる", () => {
    const fromInput: BoundedYen = Yen.input.nonNegative(Yen.inputLimit).unwrap();
    const positive: PositiveBoundedYen = Yen.input.positive(1).unwrap();
    expect([fromInput, positive]).toEqual([100_000_000, 1]);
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

  const bounded = (n: number): BoundedYen => Yen.bounded(n).unwrap();

  it("excess：a が b を超えた額。超えなければ 0", () => {
    expect(Yen.excess(bounded(900), bounded(600))).toBe(300);
    expect(Yen.excess(bounded(600), bounded(600))).toBe(0);
    expect(Yen.excess(bounded(450), bounded(600))).toBe(0);
  });

  it("addCapped：和が 1兆円以下ならそのまま、超えたら 1兆円で頭打ち", () => {
    const max = bounded(Yen.totalLimit);
    expect(Yen.addCapped(bounded(150), bounded(600))).toBe(750);
    expect(Yen.addCapped(bounded(Yen.totalLimit - 1), bounded(1))).toBe(Yen.totalLimit);
    expect(Yen.addCapped(max, bounded(1))).toBe(Yen.totalLimit);
    expect(Yen.addCapped(max, max)).toBe(Yen.totalLimit);
  });

  it("ceilDiv：2〜60 で割った切り上げ。a ≦ m × n < a ＋ n", () => {
    const n2 = IntervalMonths.of(2).unwrap();
    const n3 = IntervalMonths.of(3).unwrap();
    const n12 = IntervalMonths.of(12).unwrap();
    expect(Yen.ceilDiv(Yen.input.positive(24).unwrap(), n12)).toBe(2);
    expect(Yen.ceilDiv(Yen.input.positive(25).unwrap(), n12)).toBe(3);
    expect(Yen.ceilDiv(Yen.input.positive(8_401).unwrap(), n2)).toBe(4_201);
    expect(Yen.ceilDiv(Yen.input.positive(10_000).unwrap(), n3)).toBe(3_334);
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.integer({ min: 2, max: 60 }),
        (a, n) => {
          const m = Yen.ceilDiv(Yen.input.positive(a).unwrap(), IntervalMonths.of(n).unwrap());
          expect(a).toBeLessThanOrEqual(m * n);
          expect(m * n).toBeLessThan(a + n);
        },
      ),
    );
  });
});

describe("符号付きの上限と、二段の線形計算（domain-design §1.2）", () => {
  const T = Yen.totalLimit;
  const signed = (n: number): SignedBoundedYen => Yen.signedBounded(n).unwrap();

  it("Yen.signedBounded：絶対値が 1兆円以下なら受け入れ、超えたら拒む", () => {
    expect(Yen.signedBounded(T)).toEqual(Result.ok(T));
    expect(Yen.signedBounded(-T)).toEqual(Result.ok(-T));
    expect(Yen.signedBounded(T + 1)).toEqual(
      Result.err({ type: "AboveTotalLimit", value: T + 1, limit: T }),
    );
    expect(Yen.signedBounded(-T - 1)).toEqual(
      Result.err({ type: "AboveTotalLimit", value: -T - 1, limit: T }),
    );
    expect(Yen.signedBounded(0.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 0.5 }));
  });

  it("Yen.linear：符号付きの項も受け取る", () => {
    expect(Yen.linear([signed(-T), signed(5)], [signed(-T)])).toBe(5);
  });

  it("Yen.combine：linear の結果を、項 7 個ずつ上限ちょうどでも正しく足し引きする", () => {
    const max = signed(T);
    const big = Yen.linear([max, max, max, max, max, max, max], []);
    const seven = [big, big, big, big, big, big, big] as const;
    expect(Yen.combine(seven, [])).toBe(49 * T);
    expect(Yen.combine([], seven)).toBe(-49 * T);
    expect(Yen.combine([big], [big, big])).toBe(-7 * T);
    expect(Object.is(Yen.combine([], []), 0)).toBe(true);
  });

  it("Yen.min・Yen.max：小さい方・大きい方を返す", () => {
    fc.assert(
      fc.property(fc.integer({ min: -T, max: T }), fc.integer({ min: -T, max: T }), (a, b) => {
        expect(Yen.min(signed(a), signed(b))).toBe(Math.min(a, b));
        expect(Yen.max(signed(a), signed(b))).toBe(Math.max(a, b));
      }),
    );
  });

  it("Yen.timesBounded：a × count。上限ちょうどは受け入れ、超えたら拒む", () => {
    const b = (n: number) => Yen.bounded(n).unwrap();
    expect(Yen.timesBounded(b(600), 21)).toEqual(Result.ok(12_600));
    expect(Yen.timesBounded(b(T / 4), 4)).toEqual(Result.ok(T));
    expect(Yen.timesBounded(b(T / 4), 5)).toEqual(
      Result.err({ type: "AboveTotalLimit", value: T * 1.25, limit: T }),
    );
    expect(Yen.timesBounded(b(1), T + 1)).toEqual(
      Result.err({ type: "AboveTotalLimit", value: T + 1, limit: T }),
    );
    expect(Yen.timesBounded(b(5), 0)).toEqual(Result.ok(0));
    expect(Yen.timesBounded(b(5), -1)).toEqual(Result.err({ type: "Negative", value: -1 }));
    expect(Yen.timesBounded(b(5), 1.5)).toEqual(Result.err({ type: "NotSafeInteger", value: 1.5 }));
    const zero = Yen.timesBounded(b(5), -0);
    expect(zero.isOk() && Object.is(zero.value, 0)).toBe(true);
  });

  it("Yen.timesBounded：BigInt の厳密な積と一致する（上限以下のとき）", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: T }), fc.nat({ max: 10_000 }), (a, n) => {
        const exact = BigInt(a) * BigInt(n);
        const r = Yen.timesBounded(Yen.bounded(a).unwrap(), n);
        expect(r.isOk()).toBe(exact <= BigInt(T));
        expect(r.isOk() ? BigInt(r.value) : exact).toBe(exact);
      }),
    );
  });

  const linearYen = (n: number) => Yen.linear([signed(n)], []);
  const dayCount = (n: number): DayCount => {
    const until = PlainDate.daysUntil(PlainDate.min, PlainDate.addDays(PlainDate.min, n).unwrap());
    if (until.kind === "reached") {
      throw new Error("日数は 1 以上");
    }
    return until.days;
  };
  // 負の数の割り算も −∞ の向きに切り捨てる
  const exactFloor = (a: bigint, p: bigint, w: bigint): bigint => {
    const q = (a * p) / w;
    return a * p < 0n && q * w !== a * p ? q - 1n : q;
  };

  it("Yen.floorShare：floor(a × min(part, whole) ÷ whole) が、BigInt の厳密な値と一致する", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -T, max: T }),
        fc.boolean(),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 100_000 }),
        (a, sevenTimes, part, whole) => {
          // 7 倍すると、Yen.linear の結果の上限（7兆円）まで届く。a × whole が安全な整数を超える大きさも試す
          const s = signed(a);
          const value = sevenTimes ? Yen.linear([s, s, s, s, s, s, s], []) : linearYen(a);
          const actual = Yen.floorShare(value, dayCount(part), dayCount(whole));
          const share = BigInt(Math.min(part, whole));
          expect(BigInt(actual)).toBe(exactFloor(BigInt(value), share, BigInt(whole)));
          expect(Math.abs(actual)).toBeLessThanOrEqual(Math.abs(value));
        },
      ),
    );
  });

  it("Yen.floorPerDay：1 円未満を切り捨てる", () => {
    expect(Yen.floorPerDay(linearYen(21_000), dayCount(21))).toBe(1_000);
    expect(Yen.floorPerDay(linearYen(21_000), dayCount(19))).toBe(1_105);
    expect(Yen.floorPerDay(linearYen(5), dayCount(1))).toBe(5);
    expect(Yen.floorPerDay(linearYen(-10), dayCount(3))).toBe(-4);
  });

  it("Yen.floorShare：例（要件 §6 今週の枠：21,000円 × 7 ÷ 21 = 7,000円）と端数", () => {
    expect(Yen.floorShare(linearYen(21_000), dayCount(7), dayCount(21))).toBe(7_000);
    expect(Yen.floorShare(linearYen(10), dayCount(1), dayCount(3))).toBe(3);
    expect(Yen.floorShare(linearYen(-10), dayCount(1), dayCount(3))).toBe(-4);
    expect(Yen.floorShare(linearYen(10), dayCount(5), dayCount(3))).toBe(10);
    const max = signed(T);
    const sevenT = Yen.linear([max, max, max, max, max, max, max], []);
    expect(Yen.floorShare(sevenT, dayCount(7), dayCount(7))).toBe(7 * T);
    expect(
      Yen.floorShare(Yen.linear([], [max, max, max, max, max, max, max]), dayCount(6), dayCount(7)),
    ).toBe(-6 * T);
  });
});
