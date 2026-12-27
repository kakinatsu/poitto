import { Result } from "better-result";
import type { CardId } from "../ids";
import { type BoundedYen, type LinearYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** 1 枚のカードの、写した未払い合計（未確定分を含む。要件 §4 用語） */
export type CardBalance = {
  readonly cardId: CardId;
  readonly name: NonEmptyText;
  readonly unpaid: BoundedYen;
};

export type BalancesFields = {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly CardBalance[];
};

/** 5 つの場所の合計か、カードの未払いの合計が、合計の上限（1兆円）を超える */
export type BalancesError = { readonly type: "AboveTotalLimit" };

/**
 * 精算で写した残高（要件 §4 残高を写す場所、domain-design §3.5）。
 * 5 つの場所の合計（assets）と、全カードの未払い合計（cardsUnpaid）を、作るときに 1兆円以下と確かめて持つ。
 * カードの枚数は型で抑えられないので、合計を確かめておかないと、正味残高の計算が失敗しうるため。
 * 入力は 1 件 1億円以下でカードは 10 枚以下なので、API から来た値でこの検査に落ちることはない。
 * 作れるのは Balances.of だけ。#validated があるので、同じ形のオブジェクトリテラルも代入できない。
 */
export class Balances {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly CardBalance[];
  /** メイン口座 ＋ デビット口座 ＋ Suica ＋ PayPay ＋ 現金 */
  readonly assets: BoundedYen;
  /** 全カードの未払い合計 */
  readonly cardsUnpaid: BoundedYen;
  readonly #validated = true;

  private constructor(
    fields: BalancesFields,
    totals: { readonly assets: BoundedYen; readonly cardsUnpaid: BoundedYen },
  ) {
    this.main = fields.main;
    this.debit = fields.debit;
    this.suica = fields.suica;
    this.paypay = fields.paypay;
    this.cash = fields.cash;
    this.cards = fields.cards;
    this.assets = totals.assets;
    this.cardsUnpaid = totals.cardsUnpaid;
  }

  /** 検証を通った値であること。#validated を読む経路がないと TS が未使用とみなすため、公開する */
  get isValidated(): boolean {
    return this.#validated;
  }

  static of(fields: BalancesFields): Result<Balances, BalancesError> {
    const assets = Yen.sumBounded([
      fields.main,
      fields.debit,
      fields.suica,
      fields.paypay,
      fields.cash,
    ]);
    const cardsUnpaid = Yen.sumBounded(fields.cards.map((card) => card.unpaid));
    return assets.isOk() && cardsUnpaid.isOk()
      ? Result.ok(new Balances(fields, { assets: assets.value, cardsUnpaid: cardsUnpaid.value }))
      : Result.err({ type: "AboveTotalLimit" });
  }
}

/**
 * 正味残高 ＝ メイン口座 ＋ デビット口座 ＋ Suica ＋ PayPay ＋ 現金 − 全カードの未払い合計
 *             − 引き落とし済みと数えたのに、写した残高にまだ反映されていない額
 * （要件 §4 用語・§6）。写した残高のほうを、引き落とし後の額にそろえる。口座間の移動、カードの引き落とし、カードからのチャージでは変わらない。
 */
export const netBalance = (balances: Balances, unreflected: BoundedYen): LinearYen =>
  Yen.linear([balances.assets], [balances.cardsUnpaid, unreflected]);

/**
 * 残高を写したカードと、今のカードの、ID の組が一致するか。並び順は問わず、同じ ID が 2 回あれば別の組とみなす。
 * 下書きの cardsChanged と、確定の検証（BalancesCardsChanged）が、同じ判定になるようにここで持つ。
 */
export const sameCards = (balances: Balances, active: readonly CardId[]): boolean => {
  const written = balances.cards.map((card) => card.cardId).toSorted((a, b) => a - b);
  const expected = active.toSorted((a, b) => a - b);
  return written.length === expected.length && written.every((id, i) => id === expected[i]);
};
