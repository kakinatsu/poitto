import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount, signedAmount } from "./amount";
import { plainDate } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/** サイクル全体のペース（要件 §5.1、domain-design §3.6） */
export const Pace = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("on_track"),
    /** 精算目安日までの残り日数（今日を含まない。1 以上） */
    daysLeft: z.number().int().min(1),
    perDay: signedAmount,
  }),
  /** 目安日の当日か、過ぎた。「精算時期です」と表示する。残り日数は 1 として計算する */
  z.strictObject({ kind: z.literal("settlement_due"), perDay: signedAmount }),
]);
export type Pace = z.infer<typeof Pace>;

/** GET /api/dashboard（要件 §5.1・§6 平時ダッシュボード） */
export const GetDashboardResponse = z.strictObject({
  today: plainDate,
  cycleStartedOn: plainDate,
  settlementTargetDate: plainDate,
  spendableRemaining: signedAmount,
  debitTheoreticalBalance: signedAmount,
  external: z.strictObject({
    /** 外部払いの表示名（例：Suica） */
    label: name,
    /** 今のサイクルの外部払いの入力合計 */
    total: boundedAmount,
  }),
  /** 個別枠を設定したカテゴリだけ。並び順はカテゴリの並び順 */
  categoryRemaining: z.array(
    z.strictObject({
      categoryId: entityId,
      cycleLimit: nonNegativeInputAmount,
      remaining: signedAmount,
      over: z.boolean(),
    }),
  ),
  /** null は 1日キャップなし */
  dailyCap: z
    .strictObject({
      amount: nonNegativeInputAmount,
      todayRemaining: signedAmount,
      weekRemaining: signedAmount,
    })
    .nullable(),
  pace: Pace,
});
export type GetDashboardResponse = z.infer<typeof GetDashboardResponse>;
