import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { RatioBp } from "../money/ratio-bp";
import { type NonNegativeYen, type PositiveYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { allocate } from "./allocation";
import type { SweepRule } from "./sweep-rule";
import { buildTransfers } from "./transfer";

const y = (n: number): Yen => Yen.of(n).unwrap();
const nn = (n: number): NonNegativeYen => Yen.nonNegative(n).unwrap();
const positive = (n: number): PositiveYen => Yen.positive(n).unwrap();
const label = NonEmptyText.of("借り入れ").unwrap();
const ratio30: SweepRule = { kind: "ratio", label, ratio: RatioBp.of(3_000).unwrap() };
const fixed = (n: number): SweepRule => ({ kind: "fixed", label, amount: positive(n) });
const savingsOnly: SweepRule = { kind: "savings_only" };

describe("buildTransfers（要件 §5.3-5）", () => {
  it("来月補充額が 0 円なら、デビットの振替は省く", () => {
    expect(
      buildTransfers(
        {
          debitRefill: y(0),
          extraRepayment: nn(0),
          savingsNet: y(100),
        },
        savingsOnly,
      ),
    ).toEqual([{ kind: "savings", amount: 100 }]);
  });

  it("追加返済・貯金が 0 円なら省く（サマリ上は 0 円のまま）", () => {
    expect(
      buildTransfers(
        {
          debitRefill: y(1),
          extraRepayment: nn(0),
          savingsNet: y(0),
        },
        ratio30,
      ),
    ).toEqual([{ kind: "debit_refill", amount: 1 }]);
    expect(
      buildTransfers(
        {
          debitRefill: y(-1),
          extraRepayment: nn(5),
          savingsNet: y(0),
        },
        fixed(5),
      ),
    ).toEqual([
      { kind: "debit_return", amount: 1 },
      { kind: "extra_repayment", label: "借り入れ", amount: 5 },
    ]);
  });

  it("全額貯金のルールでは、追加返済の振替を作らない", () => {
    expect(
      buildTransfers(
        {
          debitRefill: y(0),
          extraRepayment: nn(5),
          savingsNet: y(1),
        },
        savingsOnly,
      ),
    ).toEqual([{ kind: "savings", amount: 1 }]);
  });

  it("貯金口座との差し引きが負なら貯金口座からの振替になり、0 なら省く", () => {
    expect(
      buildTransfers(
        {
          debitRefill: y(0),
          extraRepayment: nn(20_000),
          savingsNet: y(-60_000),
        },
        fixed(20_000),
      ),
    ).toEqual([
      { kind: "extra_repayment", label: "借り入れ", amount: 20_000 },
      { kind: "savings_withdrawal", amount: 60_000 },
    ]);
    expect(
      buildTransfers(
        {
          debitRefill: y(0),
          extraRepayment: nn(20_000),
          savingsNet: y(0),
        },
        fixed(20_000),
      ),
    ).toEqual([{ kind: "extra_repayment", label: "借り入れ", amount: 20_000 }]);
  });

  it("どんな額とルールでも、0 円の振替は無い。赤字なら補填があり、追加返済・貯金は無い", () => {
    const arbRule = fc.oneof(
      fc.constant(savingsOnly),
      fc.constant(ratio30),
      fc.integer({ min: 1, max: 100_000_000 }).map(fixed),
    );
    fc.assert(
      fc.property(
        fc.integer({ min: -100_000_000, max: 100_000_000 }),
        fc.integer({ min: -1_000_000_000, max: 1_000_000_000 }),
        fc.integer({ min: 0, max: 1_000_000_000 }),
        arbRule,
        (refill, total, fromSavings, rule) => {
          const allocation = allocate(y(total), rule);
          const extraRepayment =
            allocation.kind === "surplus" ? allocation.extraRepayment : Yen.zero;
          const savingsNet =
            allocation.kind === "surplus"
              ? Yen.subNonNegative(allocation.savings, nn(fromSavings))
              : y(total - fromSavings);
          const transfers = buildTransfers(
            { debitRefill: y(refill), extraRepayment, savingsNet },
            rule,
          );
          for (const t of transfers) {
            expect(t.amount).toBeGreaterThan(0);
          }
          const kinds = transfers.map((t) => t.kind);
          if (total < 0) {
            expect(kinds).toContain("savings_withdrawal");
            expect(kinds).not.toContain("savings");
            expect(kinds).not.toContain("extra_repayment");
          } else if (savingsNet > 0) {
            expect(kinds).toContain("savings");
            expect(kinds).not.toContain("savings_withdrawal");
          } else if (savingsNet < 0) {
            expect(kinds).toContain("savings_withdrawal");
            expect(kinds).not.toContain("savings");
          } else {
            expect(kinds).not.toContain("savings");
            expect(kinds).not.toContain("savings_withdrawal");
          }
        },
      ),
    );
  });
});
