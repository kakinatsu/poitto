import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Yen } from "../money/yen";
import { spentAmount } from "./spent-amount";

const input = (n: number) => Yen.input.nonNegative(n).unwrap();
const arbInput = fc.integer({ min: 0, max: Yen.inputLimit }).map(input);

describe("spentAmount（要件 §5.2：支出額とポイントの合計は 1 円以上）", () => {
  it("例：ポイントだけ・支出額だけは作れ、両方 0 円は作れない", () => {
    expect(spentAmount(input(0), input(200))).toEqual(Result.ok({ amount: 0, pointsUsed: 200 }));
    expect(spentAmount(input(1), input(0))).toEqual(Result.ok({ amount: 1, pointsUsed: 0 }));
    expect(spentAmount(input(0), input(1))).toEqual(Result.ok({ amount: 0, pointsUsed: 1 }));
    expect(spentAmount(input(0), input(0))).toEqual(Result.err({ type: "NothingSpent" }));
  });

  it("合計が 1 円以上のときだけ成功し、値をそのまま持つ", () => {
    fc.assert(
      fc.property(arbInput, arbInput, (amount, points) => {
        const result = spentAmount(amount, points);
        expect(result.isOk()).toBe(amount + points >= 1);
        if (result.isOk()) {
          expect(result.value).toEqual({ amount, pointsUsed: points });
        }
      }),
    );
  });
});
