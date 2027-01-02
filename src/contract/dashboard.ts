import { z } from "zod";
import {
  boundedAmount,
  nonNegativeAmount,
  nonNegativeInputAmount,
  positiveAmount,
  signedAmount,
} from "./amount";
import { plainDate } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/** 平日型の枠の、今日の残り（平日のときだけ残り額を持つ。要件 §5.1・§6） */
export const WeekdayToday = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("weekday"), remaining: boundedAmount }),
  z.strictObject({ kind: z.literal("not_weekday") }),
]);
export type WeekdayToday = z.infer<typeof WeekdayToday>;

/** ダッシュボードに出す予算の枠（domain-design §3.6） */
export const DashboardBox = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("weekday"),
    budgetBoxId: entityId,
    name,
    dailyAmount: nonNegativeInputAmount,
    cycleAmount: boundedAmount,
    today: WeekdayToday,
    /** 貯めた分。今日の分の余りは、翌日に入る */
    carriedOver: boundedAmount,
    /** 今日の支出のうち、ほかの枠から引いた額と、その枠の名前。無ければ null */
    overflowToday: z.strictObject({ fromBoxName: name, amount: positiveAmount }).nullable(),
  }),
  z.strictObject({
    kind: z.literal("period"),
    budgetBoxId: entityId,
    name,
    cycleAmount: boundedAmount,
    weekAllowance: signedAmount,
    /** 先週までの余り（プラス）・超過（マイナス）による今週の枠の増減。目安日を過ぎた週は null */
    weekAllowanceChange: signedAmount.nullable(),
    weekRemaining: signedAmount,
    cycleRemaining: signedAmount,
    /** cycleRemaining のうち、平日型の枠の超過で引いた額 */
    overflowReceived: boundedAmount,
    /** 1日の目安。精算目安日の当日からは null */
    dailyGuide: nonNegativeAmount.nullable(),
  }),
]);
export type DashboardBox = z.infer<typeof DashboardBox>;

/** GET /api/dashboard（要件 §5.1・§6 平時ダッシュボード） */
export const GetDashboardResponse = z.strictObject({
  cycleId: entityId,
  today: plainDate,
  cycleStartedOn: plainDate,
  settlementTargetDate: plainDate,
  boxes: z.array(DashboardBox),
  fromSavingsTotal: boundedAmount,
  settlementDue: z.boolean(),
});
export type GetDashboardResponse = z.infer<typeof GetDashboardResponse>;
