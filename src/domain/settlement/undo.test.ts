import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type CycleId, Id, type SettlementId } from "../ids";
import { planUndo } from "./undo";

const settlementId = (n: number): SettlementId => Id.of<"Settlement">(n).unwrap();
const cycleId = (n: number): CycleId => Id.of<"Cycle">(n).unwrap();
const target = { id: settlementId(7), cycleId: cycleId(3) };

describe("planUndo（直近 1 回の精算取り消し。要件 §5.3-6）", () => {
  it("直近で、次のサイクルが空なら取り消せる", () => {
    expect(planUndo(target, settlementId(7), { expenseCount: 0, topUpCount: 0 })).toEqual(
      Result.ok({ settlementId: 7, reopenCycleId: 3 }),
    );
  });

  it("直近でなければ拒む", () => {
    expect(planUndo(target, settlementId(8), { expenseCount: 0, topUpCount: 0 })).toEqual(
      Result.err({ type: "NotLatest" }),
    );
  });

  it("次のサイクルに支出か途中補充が 1 件でもあれば拒む", () => {
    const notEmpty = Result.err({ type: "NextCycleNotEmpty" });
    expect(planUndo(target, settlementId(7), { expenseCount: 1, topUpCount: 0 })).toEqual(notEmpty);
    expect(planUndo(target, settlementId(7), { expenseCount: 0, topUpCount: 1 })).toEqual(notEmpty);
  });

  it("直近で、次のサイクルが空のときだけ成功する", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        fc.nat(3),
        fc.nat(3),
        (id, latest, expenseCount, topUpCount) => {
          const r = planUndo({ id: settlementId(id), cycleId: cycleId(1) }, settlementId(latest), {
            expenseCount,
            topUpCount,
          });
          expect(r.isOk()).toBe(id === latest && expenseCount === 0 && topUpCount === 0);
        },
      ),
    );
  });
});
