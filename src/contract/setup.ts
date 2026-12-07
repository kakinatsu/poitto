import { z } from "zod";
import { nonNegativeInputAmount } from "./amount";
import { dayOfMonth, instant } from "./calendar";
import { entityId } from "./id";
import { GetSettingsResponse } from "./settings";

/**
 * POST /api/setup。初回セットアップの 4 問（要件 §5.9）。
 * ほかの設定は既定値で作る（schema §3.1）
 */
export const SetUpRequest = z.strictObject({
  payday: dayOfMonth,
  /** 給料の手取りの目安。精算ステップ 1 の初期値 */
  defaultSalary: nonNegativeInputAmount,
  /** 変動費の月枠。2 回目のサイクルから使う */
  variableBudget: nonNegativeInputAmount,
  /** 今のデビット口座の残高。初回サイクルの開始残高と変動費枠になる。省略時は variableBudget と同額（要件 §5.4） */
  debitOpeningBalance: nonNegativeInputAmount.optional(),
});
export type SetUpRequest = z.infer<typeof SetUpRequest>;

export const SetUpResponse = z.strictObject({
  settings: GetSettingsResponse,
  cycle: z.strictObject({
    id: entityId,
    startedAt: instant,
    debitOpeningBalance: nonNegativeInputAmount,
    variableBudget: nonNegativeInputAmount,
  }),
});
export type SetUpResponse = z.infer<typeof SetUpResponse>;
