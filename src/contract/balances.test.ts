import { describe, expect, it } from "vitest";
import { Balances, SetupBalances, Step3BalancesInput } from "./balances";

const omit = (obj: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  Object.fromEntries(Object.entries(obj).filter(([k]) => k !== key));

const basePlaces = { main: 100_000, debit: 20_000, suica: 3_000, paypay: 2_000, cash: 5_000 };

describe("Balances（応答用）", () => {
  const valid = { ...basePlaces, cards: [{ cardId: 1, name: " Aカード ", unpaid: 12_000 }] };
  it("5 つの場所とカード未払いを受け付ける", () => {
    expect(Balances.parse(valid)).toEqual({
      ...basePlaces,
      cards: [{ cardId: 1, name: "Aカード", unpaid: 12_000 }],
    });
  });
  it.each(["main", "debit", "suica", "paypay", "cash", "cards"])("%s は必須", (key) => {
    expect(Balances.safeParse(omit(valid, key)).success).toBe(false);
  });
  it.each(["main", "debit", "suica", "paypay", "cash"])("%s は 0〜1億円", (key) => {
    expect(Balances.safeParse({ ...valid, [key]: 0 }).success).toBe(true);
    expect(Balances.safeParse({ ...valid, [key]: 100_000_000 }).success).toBe(true);
    expect(Balances.safeParse({ ...valid, [key]: -1 }).success).toBe(false);
    expect(Balances.safeParse({ ...valid, [key]: 100_000_001 }).success).toBe(false);
  });
  it("カードの項目も検証し、知らないキーを拒む", () => {
    expect(Balances.safeParse({ ...valid, x: 1 }).success).toBe(false);
    expect(
      Balances.safeParse({ ...valid, cards: [{ cardId: 0, name: "A", unpaid: 0 }] }).success,
    ).toBe(false);
    expect(
      Balances.safeParse({ ...valid, cards: [{ cardId: 1, name: "", unpaid: 0 }] }).success,
    ).toBe(false);
    expect(
      Balances.safeParse({ ...valid, cards: [{ cardId: 1, name: "A", unpaid: -1 }] }).success,
    ).toBe(false);
  });
});

describe("SetupBalances（初回セットアップの残高）", () => {
  const valid = { ...basePlaces, cards: [{ name: " Aカード ", unpaid: 5_000 }] };
  it("カードは 0〜10 件で、名前は重複不可", () => {
    expect(SetupBalances.parse(valid)).toEqual({
      ...basePlaces,
      cards: [{ name: "Aカード", unpaid: 5_000 }],
    });
    const makeCards = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ name: `カード${i}`, unpaid: 0 }));
    expect(SetupBalances.safeParse({ ...basePlaces, cards: makeCards(0) }).success).toBe(true);
    expect(SetupBalances.safeParse({ ...basePlaces, cards: makeCards(10) }).success).toBe(true);
    expect(SetupBalances.safeParse({ ...basePlaces, cards: makeCards(11) }).success).toBe(false);
    expect(
      SetupBalances.safeParse({
        ...basePlaces,
        cards: [
          { name: "A", unpaid: 100 },
          { name: " A ", unpaid: 200 },
        ],
      }).success,
    ).toBe(false);
  });
  it.each(["main", "debit", "suica", "paypay", "cash", "cards"])("%s が不正なら拒む", (key) => {
    expect(SetupBalances.safeParse(omit(valid, key)).success).toBe(false);
    if (key !== "cards") {
      expect(SetupBalances.safeParse({ ...valid, [key]: 100_000_001 }).success).toBe(false);
    }
  });
  it("カードの未払いは 0〜1億円", () => {
    expect(
      SetupBalances.safeParse({ ...basePlaces, cards: [{ name: "A", unpaid: 100_000_001 }] })
        .success,
    ).toBe(false);
  });
});

describe("Step3BalancesInput（ステップ 3 の残高）", () => {
  const valid = { ...basePlaces, cards: [{ cardId: 1, unpaid: 1_000 }] };
  it("カードは 0〜10 件で、cardId は重複不可", () => {
    expect(Step3BalancesInput.parse(valid)).toEqual(valid);
    const makeCards = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ cardId: i + 1, unpaid: 0 }));
    expect(Step3BalancesInput.safeParse({ ...basePlaces, cards: makeCards(0) }).success).toBe(true);
    expect(Step3BalancesInput.safeParse({ ...basePlaces, cards: makeCards(10) }).success).toBe(
      true,
    );
    expect(Step3BalancesInput.safeParse({ ...basePlaces, cards: makeCards(11) }).success).toBe(
      false,
    );
    expect(
      Step3BalancesInput.safeParse({
        ...basePlaces,
        cards: [
          { cardId: 1, unpaid: 100 },
          { cardId: 1, unpaid: 200 },
        ],
      }).success,
    ).toBe(false);
  });
  it.each(["main", "debit", "suica", "paypay", "cash", "cards"])("%s が不正なら拒む", (key) => {
    expect(Step3BalancesInput.safeParse(omit(valid, key)).success).toBe(false);
    if (key !== "cards") {
      expect(Step3BalancesInput.safeParse({ ...valid, [key]: -1 }).success).toBe(false);
    }
  });
});
