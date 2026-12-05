import type { Month } from "../calendar/month";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** 定期支出の区分（schema §3.3） */
export type CostGroup = "living" | "subscription" | "debt_minimum" | "other";

/** 発生パターン（要件 §4 用語、coding-guide §4.7） */
export type RecurringCostKind = "fixed" | "annual_reserve" | "variable" | "occasional";

type Common = {
  readonly id: RecurringCostId;
  readonly name: NonEmptyText;
  readonly costGroup: CostGroup;
};

/** マスタの定期支出。発生パターンごとに持つ値が違う（domain-design §3.3） */
export type RecurringCost =
  | (Common & { readonly kind: "fixed"; readonly amount: BoundedYen })
  | (Common & {
      readonly kind: "annual_reserve";
      readonly annualAmount: PositiveBoundedYen;
      readonly renewalMonth: Month;
    })
  | (Common & { readonly kind: "variable" })
  | (Common & { readonly kind: "occasional" });

/** 年払いの月割り積立額 ceil(年額 ÷ 12)（要件 §6 端数処理ルール） */
export const annualReserveInstallment = (annual: PositiveBoundedYen): PositiveBoundedYen =>
  Yen.ceilDivBy12(annual);
