import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RatioBp } from "./ratio-bp";

describe("RatioBp.of", () => {
  it("0〜10000 の整数を受け入れる", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), (n) => {
        expect(RatioBp.of(n)).toEqual(Result.ok(n));
      }),
    );
  });

  it("範囲の外の整数を拒む", () => {
    fc.assert(
      fc.property(fc.oneof(fc.integer({ max: -1 }), fc.integer({ min: 10_001 })), (n) => {
        expect(RatioBp.of(n)).toEqual(Result.err({ type: "OutOfRange", value: n }));
      }),
    );
  });

  it("境界：-1 と 10001 を拒み、0 と 10000 を受け入れる", () => {
    expect(RatioBp.of(-1)).toEqual(Result.err({ type: "OutOfRange", value: -1 }));
    expect(RatioBp.of(0)).toEqual(Result.ok(0));
    expect(RatioBp.of(10_000)).toEqual(Result.ok(10_000));
    expect(RatioBp.of(10_001)).toEqual(Result.err({ type: "OutOfRange", value: 10_001 }));
  });

  it("整数でない値を拒む", () => {
    for (const n of [0.5, 3000.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(RatioBp.of(n)).toEqual(Result.err({ type: "NotInteger", value: n }));
    }
  });

  it("-0 は 0 にそろえる", () => {
    const r = RatioBp.of(-0);
    expect(r.isOk() && Object.is(r.value, 0)).toBe(true);
  });
});
