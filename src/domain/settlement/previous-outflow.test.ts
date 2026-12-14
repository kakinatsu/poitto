import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type PositiveYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { type CheckedTransfer, previousOutflow } from "./previous-outflow";
import type { Transfer } from "./transfer";

const L = Yen.totalLimit;
const positive = (n: number): PositiveYen => Yen.positive(n).unwrap();
const label = NonEmptyText.of("借り入れ").unwrap();
const row = (transfer: Transfer, checked = true): CheckedTransfer => ({ transfer, checked });

describe("previousOutflow（前回の外への振替。要件 §6）", () => {
  it("例：チェック済みの 貯金 ＋ 追加返済 − 補填。デビットとの振替は入れない", () => {
    expect(
      previousOutflow([
        row({ kind: "debit_refill", amount: positive(35_000) }),
        row({ kind: "extra_repayment", label, amount: positive(18_000) }),
        row({ kind: "savings", amount: positive(42_000) }),
        row({ kind: "savings_withdrawal", amount: positive(5_000) }),
        row({ kind: "debit_return", amount: positive(1_000) }),
      ]),
    ).toEqual(Result.ok(55_000));
    expect(previousOutflow([])).toEqual(Result.ok(0));
    expect(
      previousOutflow([row({ kind: "savings_withdrawal", amount: positive(15_000) })]),
    ).toEqual(Result.ok(-15_000));
  });

  const arbAmount = fc.integer({ min: 1, max: 1_000_000 }).map(positive);
  const arbTransfer: fc.Arbitrary<Transfer> = fc.oneof(
    arbAmount.map((amount): Transfer => ({ kind: "debit_refill", amount })),
    arbAmount.map((amount): Transfer => ({ kind: "debit_return", amount })),
    arbAmount.map((amount): Transfer => ({ kind: "extra_repayment", label, amount })),
    arbAmount.map((amount): Transfer => ({ kind: "savings", amount })),
    arbAmount.map((amount): Transfer => ({ kind: "savings_withdrawal", amount })),
  );
  const arbRows = fc.array(
    fc.tuple(arbTransfer, fc.boolean()).map(([t, c]) => row(t, c)),
    { maxLength: 6 },
  );

  it("未チェックの行と、デビットとの振替の行を足しても、結果が変わらない", () => {
    fc.assert(
      fc.property(arbRows, arbTransfer, arbAmount, arbAmount, (rows, unchecked, refill, ret) => {
        const extra = [
          row(unchecked, false),
          row({ kind: "debit_refill", amount: refill }),
          row({ kind: "debit_return", amount: ret }),
        ];
        expect(previousOutflow([...rows, ...extra])).toEqual(previousOutflow(rows));
      }),
    );
  });

  it("絶対値が上限（1兆円）を超えたら失敗する。ちょうどなら成功する", () => {
    const over = Result.err({ type: "AboveTotalLimit" });
    expect(previousOutflow([row({ kind: "savings", amount: positive(L) })])).toEqual(Result.ok(L));
    expect(previousOutflow([row({ kind: "savings_withdrawal", amount: positive(L) })])).toEqual(
      Result.ok(-L),
    );
    expect(previousOutflow([row({ kind: "savings", amount: positive(L + 1) })])).toEqual(over);
    const huge = positive(Number.MAX_SAFE_INTEGER);
    expect(
      previousOutflow([
        row({ kind: "savings", amount: huge }),
        row({ kind: "savings", amount: huge }),
      ]),
    ).toEqual(over);
  });
});
