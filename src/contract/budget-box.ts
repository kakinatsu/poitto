import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount } from "./amount";
import { entityId } from "./id";
import { name } from "./text";

/** 一度に送れる予算の枠の上限。初期版では 2 件のみだが、将来の拡張を見込んで上限を置く */
export const BUDGET_BOXES_MAX = 100;

/** 予算の枠の型（要件 §4 用語、schema §3.2） */
export const BudgetBoxKind = z.enum(["weekday", "period"]);
export type BudgetBoxKind = z.infer<typeof BudgetBoxKind>;

/** 予算の枠マスタ（GET・PUT /api/budget-boxes） */
export const BudgetBox = z.discriminatedUnion("kind", [
  z.strictObject({
    id: entityId,
    kind: z.literal("weekday"),
    name,
    dailyAmount: nonNegativeInputAmount,
  }),
  z.strictObject({
    id: entityId,
    kind: z.literal("period"),
    name,
    cycleAmount: nonNegativeInputAmount,
  }),
]);
export type BudgetBox = z.infer<typeof BudgetBox>;

/** サイクルに写した予算の枠（schema §4.2） */
export const CycleBudgetBox = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("weekday"),
    budgetBoxId: entityId,
    dailyAmount: nonNegativeInputAmount,
    cycleAmount: boundedAmount,
  }),
  z.strictObject({
    kind: z.literal("period"),
    budgetBoxId: entityId,
    cycleAmount: boundedAmount,
  }),
]);
export type CycleBudgetBox = z.infer<typeof CycleBudgetBox>;

/** GET /api/budget-boxes。並び順で返す */
export const ListBudgetBoxesResponse = z.strictObject({
  budgetBoxes: z.array(BudgetBox),
});
export type ListBudgetBoxesResponse = z.infer<typeof ListBudgetBoxesResponse>;

/**
 * PUT /api/budget-boxes（domain-design §7.1）。
 * すべての枠を送る。追加・削除と型の変更は受け付けない
 */
export const UpdateBudgetBoxesRequest = z.strictObject({
  budgetBoxes: z
    .array(
      z.strictObject({
        id: entityId,
        name,
        /** weekday なら 1 日の目安額、period ならサイクルあたりの額 */
        amount: nonNegativeInputAmount,
      }),
    )
    .max(BUDGET_BOXES_MAX),
});
export type UpdateBudgetBoxesRequest = z.infer<typeof UpdateBudgetBoxesRequest>;

export const UpdateBudgetBoxesResponse = ListBudgetBoxesResponse;
export type UpdateBudgetBoxesResponse = z.infer<typeof UpdateBudgetBoxesResponse>;
