import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Yen } from "../money/yen";
import { needsUnrecordedConfirmation } from "./unrecorded";

describe("needsUnrecordedConfirmation（要件 §5.3-4）", () => {
  it("例：-1 円と 5,000 円は確認を求め、0 円と 4,999 円は求めない", () => {
    const check = (n: number) => needsUnrecordedConfirmation(Yen.of(n).unwrap());
    expect([check(-1), check(0), check(4_999), check(5_000)]).toEqual([true, false, false, true]);
  });

  it("amount < 0 または amount ≧ 5,000 のときだけ true", () => {
    fc.assert(
      fc.property(fc.maxSafeInteger(), (n) => {
        expect(needsUnrecordedConfirmation(Yen.of(n).unwrap())).toBe(n < 0 || n >= 5_000);
      }),
    );
  });
});
