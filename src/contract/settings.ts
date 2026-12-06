import { z } from "zod";
import { nonNegativeInputAmount, positiveInputAmount } from "./amount";
import { dayOfMonth, offsetDays } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/** 追加返済の比率（ベーシスポイント。10000 が 100%。schema §1.3） */
export const ratioBp = z.number().int().min(0).max(10_000);

/** 総スイープ額の配分ルール（要件 §5.4・§6、domain-design §3.4） */
export const SweepRule = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("savings_only") }),
  z.strictObject({ kind: z.literal("fixed"), label: name, amount: positiveInputAmount }),
  z.strictObject({ kind: z.literal("ratio"), label: name, ratioBp }),
]);
export type SweepRule = z.infer<typeof SweepRule>;

// 設定の画面で編集する項目（要件 §5.4、schema §3.1）。1日キャップの対象はカテゴリ側に持つ
const settingsShape = {
  payday: dayOfMonth,
  reminderOffsetDays: offsetDays,
  defaultSalary: nonNegativeInputAmount,
  variableBudget: nonNegativeInputAmount,
  /** null はキャップなし */
  dailyCapAmount: nonNegativeInputAmount.nullable(),
  pushEnabled: z.boolean(),
  externalPaymentLabel: name,
  /** null は未設定。未設定のままカテゴリを省略したショートカットの登録は拒む（schema §8 Q3） */
  shortcutDefaultCategoryId: entityId.nullable(),
  sweepRule: SweepRule,
};

/** GET /api/settings */
export const GetSettingsResponse = z.strictObject(settingsShape);
export type GetSettingsResponse = z.infer<typeof GetSettingsResponse>;

/** PUT /api/settings。すべての項目を送る（部分更新はしない） */
export const UpdateSettingsRequest = z.strictObject(settingsShape);
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequest>;

export const UpdateSettingsResponse = GetSettingsResponse;
export type UpdateSettingsResponse = z.infer<typeof UpdateSettingsResponse>;
