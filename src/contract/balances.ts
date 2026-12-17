import { z } from "zod";
import { nonNegativeInputAmount } from "./amount";
import { ACTIVE_CARDS_MAX } from "./card";
import { entityId } from "./id";
import { name } from "./text";

/** 写したカードの未払い残高（応答用） */
export const CardBalance = z.strictObject({
  cardId: entityId,
  name,
  unpaid: nonNegativeInputAmount,
});
export type CardBalance = z.infer<typeof CardBalance>;

/** 5 つの場所とカードごとの未払い（応答用。精算下書き・完了履歴） */
export const Balances = z.strictObject({
  main: nonNegativeInputAmount,
  debit: nonNegativeInputAmount,
  suica: nonNegativeInputAmount,
  paypay: nonNegativeInputAmount,
  cash: nonNegativeInputAmount,
  cards: z.array(CardBalance),
});
export type Balances = z.infer<typeof Balances>;

/** 初回セットアップのカードの入力（カード名と未払い。名前は重複不可。domain-design §7.1） */
export const SetupCardBalance = z.strictObject({
  name,
  unpaid: nonNegativeInputAmount,
});
export type SetupCardBalance = z.infer<typeof SetupCardBalance>;

/** 初回セットアップで写す現在の残高（要件 §5.9、domain-design §7.1） */
export const SetupBalances = z.strictObject({
  main: nonNegativeInputAmount,
  debit: nonNegativeInputAmount,
  suica: nonNegativeInputAmount,
  paypay: nonNegativeInputAmount,
  cash: nonNegativeInputAmount,
  cards: z
    .array(SetupCardBalance)
    .max(ACTIVE_CARDS_MAX)
    .refine((cards) => new Set(cards.map((c) => c.name)).size === cards.length),
});
export type SetupBalances = z.infer<typeof SetupBalances>;

/** 精算ステップ 3 のカードの入力（cardId は重複不可） */
export const Step3CardInput = z.strictObject({
  cardId: entityId,
  unpaid: nonNegativeInputAmount,
});
export type Step3CardInput = z.infer<typeof Step3CardInput>;

/** 精算ステップ 3 の残高入力（domain-design §7.1・§7.3.4） */
export const Step3BalancesInput = z.strictObject({
  main: nonNegativeInputAmount,
  debit: nonNegativeInputAmount,
  suica: nonNegativeInputAmount,
  paypay: nonNegativeInputAmount,
  cash: nonNegativeInputAmount,
  cards: z
    .array(Step3CardInput)
    .max(ACTIVE_CARDS_MAX)
    .refine((cards) => new Set(cards.map((c) => c.cardId)).size === cards.length),
});
export type Step3BalancesInput = z.infer<typeof Step3BalancesInput>;
