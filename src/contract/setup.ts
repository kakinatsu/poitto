import { z } from "zod";
import { nonNegativeInputAmount, signedAmount } from "./amount";
import { SetupBalances } from "./balances";
import { BudgetBox, CycleBudgetBox } from "./budget-box";
import { dayOfMonth, dayOfMonthParam, instant, plainDate } from "./calendar";
import { Card } from "./card";
import { entityId } from "./id";
import { GetSettingsResponse } from "./settings";

/**
 * POST /api/setup。初回セットアップの 6 問（要件 §5.9、domain-design §7.1）。
 * ほかの設定は既定値で作る（schema §3.1）
 */
export const SetUpRequest = z.strictObject({
  payday: dayOfMonth,
  /** 給料の手取りの目安。精算ステップ 1 の初期値 */
  defaultSalary: nonNegativeInputAmount,
  /** 「昼ごはん」の 1 日の目安額 */
  lunchDailyAmount: nonNegativeInputAmount,
  /** 「それ以外」の 1 サイクルあたりの額（2 回目のサイクルから使う） */
  otherCycleAmount: nonNegativeInputAmount,
  /** 初回サイクルの「それ以外」の額 */
  firstCycleOtherAmount: nonNegativeInputAmount,
  /** 今の 5 つの場所の残高とカードの未払い */
  balances: SetupBalances,
});
export type SetUpRequest = z.infer<typeof SetUpRequest>;

export const SetUpResponse = z.strictObject({
  settings: GetSettingsResponse,
  budgetBoxes: z.array(BudgetBox),
  cards: z.array(Card),
  cycle: z.strictObject({
    id: entityId,
    startedAt: instant,
    openingNetBalance: signedAmount,
    boxes: z.array(CycleBudgetBox),
  }),
});
export type SetUpResponse = z.infer<typeof SetUpResponse>;

/**
 * GET /api/setup/first-cycle。初回セットアップの 5 問目の初期値（日割り）に使う、初回サイクルの期間の見込み
 * （要件 §5.9、ui-design §6.1）。給料日は 1 問目の答え
 */
export const FirstCycleQuery = z.strictObject({ payday: dayOfMonthParam });
export type FirstCycleQuery = z.infer<typeof FirstCycleQuery>;

/**
 * 今日（サーバーの時計による JST の暦日）に始めた場合の、初回サイクルの精算目安日と日数。
 * 日数は、今日から精算目安日の前日までの日数。POST /api/setup が作る初回サイクルと同じ計算で求める
 */
export const FirstCycleResponse = z.strictObject({
  today: plainDate,
  settlementTargetDate: plainDate,
  days: z.number().int().min(1),
});
export type FirstCycleResponse = z.infer<typeof FirstCycleResponse>;
