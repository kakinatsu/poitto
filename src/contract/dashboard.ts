import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount, signedAmount } from "./amount";
import { plainDate } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/** 平日型の枠の、今日の残り（平日のときだけ残り額を持つ。要件 §5.1・§6） */
export const WeekdayToday = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("weekday"), remaining: signedAmount }),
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
    cycleRemaining: signedAmount,
  }),
  z.strictObject({
    kind: z.literal("period"),
    budgetBoxId: entityId,
    name,
    cycleAmount: boundedAmount,
    weekAllowance: signedAmount,
    weekRemaining: signedAmount,
    cycleRemaining: signedAmount,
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
  settlementDue: z.boolean(),
});
export type GetDashboardResponse = z.infer<typeof GetDashboardResponse>;
