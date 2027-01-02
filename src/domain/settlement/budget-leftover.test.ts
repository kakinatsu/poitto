import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { type BoxSpending, budgetLeftover } from "./budget-leftover";

const yen = (n: number) => Yen.of(n).unwrap();
const box = (id: number, name: string, cycleAmount: number, spent: number): BoxSpending => ({
  budgetBoxId: Id.of<"BudgetBox">(id).unwrap(),
  name: NonEmptyText.of(name).unwrap(),
  cycleAmount: Yen.bounded(cycleAmount).unwrap(),
  spent: Yen.bounded(spent).unwrap(),
});

describe("budgetLeftover（予算の余り。Issue #203 の計算例）", () => {
  it.each([
    [1, 9_800, 24_500, 1_200, 2_200, 3_500, -1_200, 4_500],
    [2, 9_800, 31_000, 1_500, 2_200, -3_000, -1_500, -2_300],
    [3, 12_000, 28_000, 0, 0, 0, 0, 0],
    [4, 9_800, 24_500, -500, 2_200, 3_500, 500, 6_200],
  ])("例 %i", (_, lunch, others, recordGap, lunchLeft, othersLeft, unrecorded, total) => {
    expect(
      budgetLeftover(
        [box(1, "昼ごはん", 12_000, lunch), box(2, "それ以外", 28_000, others)],
        yen(recordGap),
      ),
    ).toEqual(
      Result.ok({
        boxes: [
          { budgetBoxId: 1, name: "昼ごはん", leftover: lunchLeft },
          { budgetBoxId: 2, name: "それ以外", leftover: othersLeft },
        ],
        unrecorded,
        total,
      }),
    );
  });

  it("合計が安全な整数の範囲を超えたら失敗する", () => {
    expect(budgetLeftover([box(1, "枠", 1, 0)], yen(-Number.MAX_SAFE_INTEGER))).toEqual(
      Result.err({ type: "OutOfSafeRange", operation: "add" }),
    );
  });

  it("合計は 変動費の枠 −（支出合計 − 貯金から出した額 ＋ 記録漏れ）と一致する", () => {
    const amount = fc.nat(1_000_000);
    fc.assert(
      fc.property(
        fc.array(fc.tuple(amount, amount, amount), { maxLength: 5 }),
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        (entries, recordGap) => {
          const sum = (pick: (entry: readonly [number, number, number]) => number) =>
            entries.reduce((total, entry) => total + pick(entry), 0);
          const boxes = entries.map(([cycleAmount, spent], i) =>
            box(i + 1, "枠", cycleAmount, spent),
          );
          const fromSavings = sum(([, , marked]) => marked);
          const expenseTotal = sum(([, spent]) => spent) + fromSavings;
          const variableTotal = expenseTotal - fromSavings + recordGap;
          expect(budgetLeftover(boxes, yen(recordGap)).unwrap().total).toBe(
            sum(([cycleAmount]) => cycleAmount) - variableTotal,
          );
        },
      ),
    );
  });
});
