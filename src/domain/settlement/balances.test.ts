import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type CardId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { Balances, type BalancesFields, netBalance, sameCards } from "./balances";

const L = Yen.totalLimit;
const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const cardId = (n: number): CardId => Id.of<"Card">(n).unwrap();
const card = (n: number, unpaid: number) => ({
  cardId: cardId(n),
  name: NonEmptyText.of(`カード${n}`).unwrap(),
  unpaid: yen(unpaid),
});
const fields = (
  main: number,
  debit: number,
  suica: number,
  paypay: number,
  cash: number,
  cards: readonly number[],
): BalancesFields => ({
  main: yen(main),
  debit: yen(debit),
  suica: yen(suica),
  paypay: yen(paypay),
  cash: yen(cash),
  cards: cards.map((unpaid, i) => card(i + 1, unpaid)),
});
const net = (f: BalancesFields, unreflected = 0) =>
  netBalance(Balances.of(f).unwrap(), Yen.bounded(unreflected).unwrap());

describe("Balances.of（写した残高）", () => {
  it("5 つの場所の合計と、カードの未払い合計を持つ", () => {
    const b = Balances.of(fields(140_000, 15_000, 2_000, 0, 3_000, [30_000, 10_000])).unwrap();
    expect([b.assets, b.cardsUnpaid, b.isValidated]).toEqual([160_000, 40_000, true]);
    expect([b.main, b.debit, b.suica, b.paypay, b.cash]).toEqual([
      140_000, 15_000, 2_000, 0, 3_000,
    ]);
    expect(b.cards).toEqual([card(1, 30_000), card(2, 10_000)]);
  });

  it("どちらかの合計が上限（1兆円）を超えたら作れない。ちょうどなら作れる", () => {
    const over = Result.err({ type: "AboveTotalLimit" });
    expect(Balances.of(fields(L, 0, 0, 0, 0, [L])).isOk()).toBe(true);
    expect(Balances.of(fields(L, 0, 0, 0, 1, []))).toEqual(over);
    expect(Balances.of(fields(0, 0, 0, 0, 0, [L, 1]))).toEqual(over);
  });
});

describe("netBalance（正味残高。要件 §4 用語・§6）", () => {
  it("例：要件 §6 例1 の残高は 120,000 円", () => {
    expect(net(fields(140_000, 15_000, 2_000, 0, 3_000, [40_000]))).toBe(120_000);
  });

  it("引き落とし済みと数えたのに、まだ反映されていない額を引く", () => {
    expect(net(fields(150_000, 15_000, 2_000, 0, 3_000, [40_000]), 10_000)).toBe(120_000);
  });

  const amount = fc.integer({ min: 0, max: 100_000_000 });
  const arbFields = fc
    .tuple(
      amount,
      amount,
      amount,
      amount,
      amount,
      fc.array(amount, { minLength: 1, maxLength: 10 }),
    )
    .map(([a, b, c, d, e, cards]) => fields(a, b, c, d, e, cards));
  const places = ["main", "debit", "suica", "paypay", "cash"] as const;

  it("2 つの場所の間で同じ額を動かしても、結果が変わらない", () => {
    fc.assert(
      fc.property(
        arbFields,
        fc.constantFrom(...places),
        fc.constantFrom(...places),
        amount,
        (f, from, to, x) => {
          const moved = Math.min(x, f[from]);
          const after = { ...f, [from]: yen(f[from] - moved) };
          const both = { ...after, [to]: yen(after[to] + moved) };
          expect(net(both)).toBe(net(f));
        },
      ),
    );
  });

  it("カードの未払いを x 増やし、メインを x 増やしても（カードからの借り入れ）、変わらない", () => {
    fc.assert(
      fc.property(arbFields, amount, (f, x) => {
        const [first, ...rest] = f.cards;
        if (first === undefined) {
          return;
        }
        const borrowed = {
          ...f,
          main: yen(f.main + x),
          cards: [{ ...first, unpaid: yen(first.unpaid + x) }, ...rest],
        };
        expect(net(borrowed)).toBe(net(f));
      }),
    );
  });
});

describe("sameCards（写したカードと今のカードの、ID の組が一致するか）", () => {
  const same = (written: readonly number[], active: readonly number[]) =>
    sameCards(
      Balances.of({ ...fields(0, 0, 0, 0, 0, []), cards: written.map((n) => card(n, 0)) }).unwrap(),
      active.map(cardId),
    );

  it.each([
    { name: "同じ並び", written: [1, 2], active: [1, 2], expected: true },
    { name: "どちらもカードなし", written: [], active: [], expected: true },
    { name: "今のカードの並びが逆", written: [1, 2], active: [2, 1], expected: true },
    { name: "写したカードの並びが逆", written: [2, 1], active: [1, 2], expected: true },
    { name: "数字の大小と文字の順が違う ID", written: [10, 9], active: [9, 10], expected: true },
    { name: "写した後にカードが増えた", written: [1], active: [1, 2], expected: false },
    { name: "写した後にカードが減った", written: [1, 2], active: [1], expected: false },
    { name: "枚数は同じで ID が違う", written: [1, 2], active: [1, 3], expected: false },
    { name: "写した側に同じ ID が 2 回", written: [1, 1], active: [1, 2], expected: false },
    { name: "今の側に同じ ID が 2 回", written: [1, 2], active: [1, 1], expected: false },
    { name: "重複した ID が違う", written: [1, 1, 2], active: [1, 2, 2], expected: false },
  ])("$name：$written と $active は $expected", ({ written, active, expected }) => {
    expect(same(written, active)).toBe(expected);
  });
});
