import { describe, expect, it } from "vitest";
import type { SettlementDraftResponse } from "../../../contract/settlement-draft";
import {
  type CardBreakdowns,
  createStep3Cards,
  parseStep3Cards,
  type Step3CardState,
  setStep3CardAmount,
} from "./step3-cards";

const AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：120,000）。";

const step3 = (unpaid: number | null): SettlementDraftResponse["step3"] => ({
  balances:
    unpaid === null
      ? null
      : {
          main: 0,
          debit: 0,
          suica: 0,
          paypay: 0,
          cash: 0,
          cards: [{ cardId: 7, name: "メインカード", unpaid }],
        },
  stale: false,
  cardsChanged: false,
  activeCards: [{ id: 7, name: "メインカード" }],
  recentCharges: [],
});

const known = (billed: number, pending: number): CardBreakdowns =>
  new Map([[7, { billed, pending }]]);

const card = (
  billedText: string,
  pendingText: string,
  savedTotal: number | null = null,
): Step3CardState => ({
  cardId: 7,
  name: "メインカード",
  savedTotal,
  billedText,
  pendingText,
  billedError: null,
  pendingError: null,
});

describe("createStep3Cards（2 つの欄の初期値）", () => {
  it.each([
    ["未保存なら空欄", null, new Map(), card("", "")],
    [
      "この画面で保存した額と合計が合えば、2 つの額を戻す",
      40_000,
      known(30_000, 10_000),
      card("30000", "10000"),
    ],
    [
      "内訳が分からなければ、合計を次回請求額の欄に入れず、別に持つ",
      40_000,
      new Map(),
      card("", "", 40_000),
    ],
    [
      "別の端末などで合計が変わっていたら、覚えていた額を使わない",
      50_000,
      known(30_000, 10_000),
      card("", "", 50_000),
    ],
    ["合計が 0 円なら、どちらも 0 円と分かる", 0, new Map(), card("0", "0")],
  ] as const)("%s", (_title, unpaid, breakdowns, expected) => {
    expect(createStep3Cards(step3(unpaid), breakdowns)).toEqual([expected]);
  });

  it("保存のあとに増えたカードは、空欄で始める", () => {
    const draft = {
      ...step3(40_000),
      activeCards: [
        { id: 8, name: "新しいカード" },
        { id: 7, name: "メインカード" },
      ],
      recentCharges: [],
    };
    expect(createStep3Cards(draft, new Map()).map((c) => [c.cardId, c.savedTotal])).toEqual([
      [8, null],
      [7, 40_000],
    ]);
  });
});

describe("parseStep3Cards（足し算と検証）", () => {
  it.each([
    ["2 つの額を足す", card("30,000", "10,000円"), 40_000],
    ["空欄は 0 円とみなす", card("30000", ""), 30_000],
    ["合計がちょうど 1 億円なら通す", card("99999999", "1"), 100_000_000],
    ["前に写した合計は、2 つとも空欄ならそのまま送る", card("", " ", 40_000), 40_000],
    ["前に写した合計は、2 つとも入れたら置き換える", card("20000", "0", 40_000), 20_000],
  ])("%s", (_title, input, unpaid) => {
    expect(parseStep3Cards([input])).toMatchObject({ ok: true, inputs: [{ cardId: 7, unpaid }] });
  });

  it("覚えておく内訳は、2 つの額が分かるカードの分だけ", () => {
    const parsed = parseStep3Cards([card("30000", "10000"), { ...card("", "", 5000), cardId: 8 }]);
    expect(parsed).toMatchObject({ breakdowns: known(30_000, 10_000) });
  });

  it.each([
    ["範囲外・読めない額は、その欄のエラー", card("-5", "abc"), AMOUNT_ERROR, AMOUNT_ERROR],
    [
      "合計が 1 億円を超えたら、未確定の利用額の欄で知らせる",
      card("100000000", "1"),
      null,
      "次回請求額と未確定の利用額の合計が 1 億円を超えています。",
    ],
    [
      "前に写した合計があるとき、片方だけの入力は 0 円で補わない",
      card("20000", "", 40_000),
      null,
      "前に写した合計（40,000円）を直すときは、この欄も入れてください（なければ 0）。",
    ],
    [
      "未確定の利用額だけを入れたときも同じ",
      card("", "5000", 40_000),
      "前に写した合計（40,000円）を直すときは、この欄も入れてください（なければ 0）。",
      null,
    ],
  ])("%s", (_title, input, billedError, pendingError) => {
    const parsed = parseStep3Cards([{ ...card("1", "1"), cardId: 8 }, input]);
    expect(parsed).toEqual({
      ok: false,
      cards: [
        { ...card("1", "1"), cardId: 8 },
        { ...input, billedError, pendingError },
      ],
    });
  });
});

describe("setStep3CardAmount", () => {
  it("そのカードの欄だけを変え、2 欄のエラーを消す", () => {
    const failed = { ...card("100000000", "1"), pendingError: "合計のエラー" };
    const other = { ...failed, cardId: 8 };
    expect(setStep3CardAmount([failed, other], 7, "billed", "5")).toEqual([card("5", "1"), other]);
    expect(setStep3CardAmount([failed, other], 7, "pending", "0")).toEqual([
      card("100000000", "0"),
      other,
    ]);
  });
});
