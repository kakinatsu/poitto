import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { resolveOccurredOn } from "./occurred-on";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const start = date(2026, 12, 1);
const today = date(2026, 12, 7);
const outOfRange = Result.err({ type: "OccurredOnOutOfRange", earliest: start, latest: today });

describe("resolveOccurredOn（要件 §5.2）", () => {
  it("省略したら今日にする", () => {
    expect(resolveOccurredOn(null, start, today)).toEqual(Result.ok(today));
  });

  it("サイクルの開始日と今日は、両端とも受け付ける", () => {
    expect(resolveOccurredOn(start, start, today)).toEqual(Result.ok(start));
    expect(resolveOccurredOn(today, start, today)).toEqual(Result.ok(today));
  });

  it("開始日の前日と明日は拒み、指定できる範囲を返す", () => {
    expect(resolveOccurredOn(date(2026, 11, 30), start, today)).toEqual(outOfRange);
    expect(resolveOccurredOn(date(2026, 12, 8), start, today)).toEqual(outOfRange);
  });

  it("性質：受け付けるのは、開始日〜今日の日付だけ", () => {
    const base = date(2026, 1, 1);
    const day = fc.integer({ min: 0, max: 400 }).map((n) => PlainDate.addDays(base, n).unwrap());
    fc.assert(
      fc.property(day, day, day, (requested, cycleStart, now) => {
        const r = resolveOccurredOn(requested, cycleStart, now);
        expect(r.isOk()).toBe(requested >= cycleStart && requested <= now);
      }),
    );
  });
});
