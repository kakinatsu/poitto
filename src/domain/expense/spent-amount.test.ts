import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type BoundedYen, Yen } from "../money/yen";
import { type SpentAmount, spentAmount } from "./spent-amount";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();

describe("SpentAmount・spentAmount（要件 §5.2、domain-design §3.2）", () => {
  it("支出額とポイントの組を作れる（全額ポイント払い・ポイントなしも可）", () => {
    const mixed = spentAmount(yen(1_000), yen(200)).unwrap();
    expect([mixed.amount, mixed.pointsUsed, mixed.isValidated]).toEqual([1_000, 200, true]);

    const cashOnly = spentAmount(yen(1_000), yen(0)).unwrap();
    expect([cashOnly.amount, cashOnly.pointsUsed]).toEqual([1_000, 0]);

    const pointsOnly = spentAmount(yen(0), yen(500)).unwrap();
    expect([pointsOnly.amount, pointsOnly.pointsUsed]).toEqual([0, 500]);
  });

  it("支出額とポイントがどちらも 0 円なら NothingSpent で拒む", () => {
    expect(spentAmount(yen(0), yen(0))).toEqual(Result.err({ type: "NothingSpent" }));
  });

  it("性質：合計が 1 円以上なら必ず成功し、どちらも 0 円のときだけ失敗する", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: Yen.inputLimit }),
        fc.integer({ min: 0, max: Yen.inputLimit }),
        (a, p) => {
          const r = spentAmount(yen(a), yen(p));
          if (a === 0 && p === 0) {
            expect(r).toEqual(Result.err({ type: "NothingSpent" }));
          } else {
            expect(r.isOk()).toBe(true);
            const v = r.unwrap();
            expect(v.amount).toBe(a);
            expect(v.pointsUsed).toBe(p);
          }
        },
      ),
    );
  });

  it("同じ形のオブジェクトリテラルは代入できない（tsc --noEmit で確かめる）", () => {
    const lookalike = {
      amount: yen(100),
      pointsUsed: yen(0),
      isValidated: true,
    };
    // @ts-expect-error #validated を持たないので、構造が同じでも代入できない
    const spent: SpentAmount = lookalike;
    expect(spent.isValidated).toBe(true);
  });
});
