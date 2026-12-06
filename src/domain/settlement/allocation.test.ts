import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RatioBp } from "../money/ratio-bp";
import { type PositiveYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { allocate } from "./allocation";
import type { SweepRule } from "./sweep-rule";

const y = (n: number): Yen => Yen.of(n).unwrap();
const positive = (n: number): PositiveYen => Yen.positive(n).unwrap();
const label = NonEmptyText.of("借り入れ").unwrap();
const ratio = (bp: number): SweepRule => ({ kind: "ratio", label, ratio: RatioBp.of(bp).unwrap() });
const fixed = (n: number): SweepRule => ({ kind: "fixed", label, amount: positive(n) });
const savingsOnly: SweepRule = { kind: "savings_only" };

const arbRule = fc.oneof(
  fc.constant(savingsOnly),
  fc.integer({ min: 0, max: 10_000 }).map(ratio),
  fc.integer({ min: 1, max: 100_000_000 }).map(fixed),
);
const arbTotal = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });

describe("allocate（要件 §6 総スイープ額の配分）", () => {
  it("全額貯金：追加返済 0、貯金 ＝ 総スイープ額", () => {
    expect(allocate(y(60_000), savingsOnly)).toEqual({
      kind: "surplus",
      extraRepayment: 0,
      savings: 60_000,
    });
  });

  it("比率指定：追加返済は 1 円未満切り捨て、貯金は残り（例2）", () => {
    expect(allocate(y(39_583), ratio(3_000))).toEqual({
      kind: "surplus",
      extraRepayment: 11_874,
      savings: 27_709,
    });
  });

  it("固定額指定：総スイープ額が固定額以上なら固定額、未満なら総スイープ額で頭打ち", () => {
    expect(allocate(y(60_000), fixed(20_000))).toEqual({
      kind: "surplus",
      extraRepayment: 20_000,
      savings: 40_000,
    });
    expect(allocate(y(20_000), fixed(20_000))).toEqual({
      kind: "surplus",
      extraRepayment: 20_000,
      savings: 0,
    });
    expect(allocate(y(15_000), fixed(20_000))).toEqual({
      kind: "surplus",
      extraRepayment: 15_000,
      savings: 0,
    });
  });

  it("総スイープ額 0 円は、どのルールでも追加返済・貯金ともに 0", () => {
    for (const rule of [savingsOnly, ratio(3_000), fixed(20_000)]) {
      expect(allocate(y(0), rule)).toEqual({ kind: "surplus", extraRepayment: 0, savings: 0 });
    }
  });

  it("赤字：追加返済・貯金は無く、不足額 ＝ −総スイープ額（例3）", () => {
    expect(allocate(y(-15_000), ratio(3_000))).toEqual({ kind: "deficit", shortfall: 15_000 });
    expect(allocate(y(-1), fixed(20_000))).toEqual({ kind: "deficit", shortfall: 1 });
  });

  it("どんな額とルールでも、追加返済 ＋ 貯金 ＝ 総スイープ額、0 ≦ 追加返済 ≦ 総スイープ額。赤字なら不足額 ＝ −総スイープ額", () => {
    fc.assert(
      fc.property(arbTotal, arbRule, (total, rule) => {
        const a = allocate(y(total), rule);
        switch (a.kind) {
          case "surplus":
            expect(total).toBeGreaterThanOrEqual(0);
            expect(a.extraRepayment + a.savings).toBe(total);
            expect(a.extraRepayment).toBeGreaterThanOrEqual(0);
            expect(a.extraRepayment).toBeLessThanOrEqual(total);
            break;
          case "deficit":
            expect(total).toBeLessThan(0);
            expect(a.shortfall).toBe(-total);
            break;
        }
      }),
    );
  });

  it("固定額指定の追加返済は、固定額を超えない", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 1, max: 100_000_000 }),
        (total, amount) => {
          const a = allocate(y(total), fixed(amount));
          expect(a.kind === "surplus" && a.extraRepayment === Math.min(total, amount)).toBe(true);
        },
      ),
    );
  });
});
