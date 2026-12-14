import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type CardId, Id } from "../ids";
import { type BoundedYen, type PositiveYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  type Balances,
  type CheckedTransfer,
  needsUnrecordedConfirmation,
  netBalance,
  previousOutflow,
} from "./balances";
import type { Transfer } from "./transfer";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const pos = (n: number): PositiveYen => Yen.positive(n).unwrap();
const signed = (n: number): Yen => Yen.of(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const cardId = (n: number): CardId => Id.of<"Card">(n).unwrap();

const makeBalances = (overrides: Partial<Balances> = {}): Balances => ({
  main: yen(140_000),
  debit: yen(15_000),
  suica: yen(2_000),
  paypay: yen(0),
  cash: yen(3_000),
  cards: [{ cardId: cardId(1), name: text("Aカード"), unpaid: yen(40_000) }],
  ...overrides,
});

describe("netBalance（要件 §4 用語・§6、domain-design §4.2）", () => {
  it("例1：140,000 + 15,000 + 2,000 + 0 + 3,000 − 40,000 ＝ 120,000", () => {
    expect(netBalance(makeBalances())).toBe(120_000);
  });

  it("性質：2 つの場所の間の移動（メイン −x、デビット +x 等）やカードでの借り入れ（メイン +x、未払い +x）で変わらない", () => {
    const upTo = (max: number) => fc.integer({ min: 0, max });
    fc.assert(
      fc.property(
        upTo(10_000_000),
        upTo(10_000_000),
        upTo(10_000_000),
        upTo(10_000_000),
        upTo(10_000_000),
        upTo(10_000_000),
        fc.integer({ min: 0, max: 1_000_000 }),
        (main, debit, suica, paypay, cash, unpaid, move) => {
          const base = makeBalances({
            main: yen(main + move),
            debit: yen(debit),
            suica: yen(suica),
            paypay: yen(paypay),
            cash: yen(cash),
            cards: [{ cardId: cardId(1), name: text("A"), unpaid: yen(unpaid) }],
          });
          // メイン → デビットへ移動
          const movedToDebit = {
            ...base,
            main: yen(main),
            debit: yen(debit + move),
          };
          expect(netBalance(movedToDebit)).toBe(netBalance(base));

          // カード払いによる増額（メイン +move、未払い +move）
          const cardCharged = {
            ...base,
            main: yen(main + move + move),
            cards: [{ cardId: cardId(1), name: text("A"), unpaid: yen(unpaid + move) }],
          };
          expect(netBalance(cardCharged)).toBe(netBalance(base));
        },
      ),
    );
  });
});

describe("previousOutflow（要件 §6、domain-design §3.5・§4.2）", () => {
  const checked = (transfer: Transfer): CheckedTransfer => ({ transfer, checked: true });
  const unchecked = (transfer: Transfer): CheckedTransfer => ({ transfer, checked: false });

  it("チェック済みの貯金・追加返済を足し、補填を引く", () => {
    expect(
      previousOutflow([
        checked({ kind: "debit_refill", amount: pos(35_000) }),
        checked({ kind: "extra_repayment", label: text("借入"), amount: pos(18_000) }),
        checked({ kind: "savings", amount: pos(42_000) }),
      ]),
    ).toBe(60_000);
    expect(
      previousOutflow([
        checked({ kind: "debit_return", amount: pos(10_000) }),
        checked({ kind: "savings_withdrawal", amount: pos(15_000) }),
      ]),
    ).toBe(-15_000);
  });

  it("性質：未チェックの行と debit_refill・debit_return の行を足しても結果が変わらない", () => {
    const arbTransfer: fc.Arbitrary<Transfer> = fc.oneof(
      fc.integer({ min: 1, max: 1_000_000 }).map((n) => ({
        kind: "debit_refill" as const,
        amount: pos(n),
      })),
      fc.integer({ min: 1, max: 1_000_000 }).map((n) => ({
        kind: "debit_return" as const,
        amount: pos(n),
      })),
      fc.integer({ min: 1, max: 1_000_000 }).map((n) => ({
        kind: "extra_repayment" as const,
        label: text("返済"),
        amount: pos(n),
      })),
      fc.integer({ min: 1, max: 1_000_000 }).map((n) => ({
        kind: "savings" as const,
        amount: pos(n),
      })),
      fc.integer({ min: 1, max: 1_000_000 }).map((n) => ({
        kind: "savings_withdrawal" as const,
        amount: pos(n),
      })),
    );

    fc.assert(
      fc.property(
        fc.array(fc.record({ transfer: arbTransfer, checked: fc.boolean() }), { maxLength: 6 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        (base, n) => {
          const extra: readonly CheckedTransfer[] = [
            unchecked({ kind: "savings", amount: pos(n) }),
            unchecked({ kind: "extra_repayment", label: text("返済"), amount: pos(n) }),
            unchecked({ kind: "savings_withdrawal", amount: pos(n) }),
            checked({ kind: "debit_refill", amount: pos(n) }),
            checked({ kind: "debit_return", amount: pos(n) }),
          ];
          expect(previousOutflow([...base, ...extra])).toBe(previousOutflow(base));
        },
      ),
    );
  });
});

describe("needsUnrecordedConfirmation（要件 §5.3-4、domain-design §4.2）", () => {
  it("マイナスまたは 5,000 円以上なら true、0〜4,999 円なら false", () => {
    expect(needsUnrecordedConfirmation(signed(-1))).toBe(true);
    expect(needsUnrecordedConfirmation(signed(0))).toBe(false);
    expect(needsUnrecordedConfirmation(signed(4_999))).toBe(false);
    expect(needsUnrecordedConfirmation(signed(5_000))).toBe(true);

    fc.assert(
      fc.property(fc.integer({ min: -100_000, max: 100_000 }), (n) => {
        expect(needsUnrecordedConfirmation(signed(n))).toBe(n < 0 || n >= 5_000);
      }),
    );
  });
});
