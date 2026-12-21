import { z } from "zod";
import { nonNegativeInputAmount, signedAmount } from "./amount";
import { SetupBalances } from "./balances";
import { BudgetBox, CycleBudgetBox } from "./budget-box";
import { dayOfMonth, instant, plainDate } from "./calendar";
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
  /** 初回サイクルの「それ以外」の額（利用者が使うつもりの額として宣言した額） */
  firstCycleOtherAmount: nonNegativeInputAmount,
  /**
   * 初回サイクルの「昼ごはん」の額を決める平日の数。画面が「1 日の額 × 平日の数」を見せて、利用者が合意した数。
   * サーバーは lunchDailyAmount × この数を初回サイクルの額にする。
   * null は、画面が額を見せられなかったときで、サーバーが登録の時点の平日の数で決める
   */
  firstCycleLunchWeekdays: z.number().int().min(0).nullable(),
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
 * GET /api/setup/first-cycle のクエリ。給料日（1〜31）を 10 進の数字で送る。
 * "01"・"1e1"・" 1" のような、Number() なら数値になる書き方は拒む
 */
export const GetFirstCycleQuery = z.strictObject({
  payday: z
    .string()
    .regex(/^[1-9][0-9]?$/)
    .transform(Number)
    .pipe(dayOfMonth),
});
export type GetFirstCycleQuery = z.infer<typeof GetFirstCycleQuery>;

/**
 * GET /api/setup/first-cycle。今セットアップしたときの初回サイクル（要件 §5.9、domain-design §7.1）。
 * 初回セットアップ 5 問目の日割りの初期値を、画面が作るために使う
 */
export const GetFirstCycleResponse = z.strictObject({
  /** サーバーの時計による JST の今日。初回サイクルの開始日 */
  today: plainDate,
  /** 初回サイクルの次回精算目安日 */
  settlementTargetDate: plainDate,
  /** 初回サイクルの日数：今日から次回精算目安日の前日まで */
  days: z.number().int().min(1),
  /** 初回サイクルの平日の数（祝日を除く）。昼ごはんの枠の初回の額（1 日の額 × 平日の数）を見せるのに使う */
  weekdays: z.number().int().min(0),
});
export type GetFirstCycleResponse = z.infer<typeof GetFirstCycleResponse>;
