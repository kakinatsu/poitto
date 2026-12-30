import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount, signedAmount } from "./amount";
import { BUDGET_BOXES_MAX } from "./budget-box";
import { plainDate } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/** 計画の計算結果に含める予算の枠の 1 件 */
export const PlanBudgetBox = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("weekday"),
    id: entityId,
    name,
    dailyAmount: nonNegativeInputAmount,
    cycleAmount: boundedAmount,
  }),
  z.strictObject({
    kind: z.literal("period"),
    id: entityId,
    name,
    cycleAmount: boundedAmount,
  }),
]);
export type PlanBudgetBox = z.infer<typeof PlanBudgetBox>;

/** 目安額がなく 0 円で数えた毎月変動の定期支出 */
export const UnestimatedVariableCost = z.strictObject({
  id: entityId,
  name,
});
export type UnestimatedVariableCost = z.infer<typeof UnestimatedVariableCost>;

/** 合計に入れずに別に示す不定期の定期支出 */
export const OccasionalPlanCost = z.strictObject({
  id: entityId,
  name,
  referenceAmount: nonNegativeInputAmount.nullable(),
});
export type OccasionalPlanCost = z.infer<typeof OccasionalPlanCost>;

/** 定期支出の内訳 */
export const PlanRecurringCosts = z.strictObject({
  total: boundedAmount,
  includedCount: z.number().int().min(0),
  unestimatedVariables: z.array(UnestimatedVariableCost),
  occasional: z.array(OccasionalPlanCost),
});
export type PlanRecurringCosts = z.infer<typeof PlanRecurringCosts>;

/** 平日数を数えた次のサイクルの期間と日数 */
export const PlanPeriod = z.strictObject({
  start: plainDate,
  end: plainDate,
  weekdays: z.number().int().min(0),
});
export type PlanPeriod = z.infer<typeof PlanPeriod>;

/** 直近の確定済み精算からの実績 */
export const PreviousPlanActual = z.strictObject({
  startedOn: plainDate,
  completedOn: plainDate,
  salary: nonNegativeInputAmount,
  recurringCostTotal: boundedAmount,
  variableTotal: signedAmount,
});
export type PreviousPlanActual = z.infer<typeof PreviousPlanActual>;

/** 1か月の計画の計算結果（GET /api/plan・POST /api/plan/preview・PUT /api/plan） */
export const PlanResponse = z.strictObject({
  salary: nonNegativeInputAmount,
  recurringCosts: PlanRecurringCosts,
  budgetBoxes: z.array(PlanBudgetBox),
  budgetBoxTotal: boundedAmount,
  /** 給料の見込み − 定期支出の合計 − 枠ごとのサイクルの額の合計（負なら不足） */
  surplus: signedAmount,
  period: PlanPeriod,
  previousActual: PreviousPlanActual.nullable(),
});
export type PlanResponse = z.infer<typeof PlanResponse>;

/** 編集中の給料と枠の額（POST /api/plan/preview・PUT /api/plan） */
export const PlanInputRequest = z.strictObject({
  defaultSalary: nonNegativeInputAmount,
  budgetBoxes: z
    .array(
      z.strictObject({
        id: entityId,
        /** weekday なら 1 日の目安額、period ならサイクルあたりの額 */
        amount: nonNegativeInputAmount,
      }),
    )
    .max(BUDGET_BOXES_MAX),
});
export type PlanInputRequest = z.infer<typeof PlanInputRequest>;

export const GetPlanResponse = PlanResponse;
export type GetPlanResponse = PlanResponse;

export const PreviewPlanRequest = PlanInputRequest;
export type PreviewPlanRequest = PlanInputRequest;

export const PreviewPlanResponse = PlanResponse;
export type PreviewPlanResponse = PlanResponse;

export const UpdatePlanRequest = PlanInputRequest;
export type UpdatePlanRequest = PlanInputRequest;

export const UpdatePlanResponse = PlanResponse;
export type UpdatePlanResponse = PlanResponse;
