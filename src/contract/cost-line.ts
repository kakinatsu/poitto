import { z } from "zod";
import { nonNegativeInputAmount } from "./amount";
import { entityId } from "./id";
import { CostGroup, RecurringCostKind } from "./recurring-cost";
import { name } from "./text";

/** 一度に送れる精算ステップ 2 の行の数の上限。定期支出の上限と臨時固定費を合わせても足りる値 */
export const COST_LINES_MAX = 200;

/**
 * 行の出どころ（schema §5.2 の source）。
 * pre_start は初回精算だけに出る「使い始める前の利用分」（要件 §5.9）
 */
export const CostLineSource = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("recurring_cost"),
    recurringCostId: entityId,
    ruleKind: RecurringCostKind,
    costGroup: CostGroup,
  }),
  z.strictObject({ kind: z.literal("adhoc") }),
  z.strictObject({ kind: z.literal("pre_start") }),
]);
export type CostLineSource = z.infer<typeof CostLineSource>;

/**
 * 精算の下書きの行（domain-design §3.3）。確定と未確定を別の形にする。
 * 未確定になりうるのは、毎月変動の定期支出と pre_start の行だけ
 */
export const CostLine = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("confirmed"),
    source: CostLineSource,
    name,
    amount: nonNegativeInputAmount,
    /** 利用者が金額を手で入れた・上書きした。下書きの再開時に、マスタの変更で上書きしない */
    edited: z.boolean(),
  }),
  z.strictObject({
    state: z.literal("unconfirmed"),
    source: z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("recurring_cost"),
        recurringCostId: entityId,
        ruleKind: z.literal("variable"),
        costGroup: CostGroup,
      }),
      z.strictObject({ kind: z.literal("pre_start") }),
    ]),
    name,
  }),
]);
export type CostLine = z.infer<typeof CostLine>;

/** 完了した精算の行。すべて確定している（domain-design §3.3 の ConfirmedCostLine） */
export const ConfirmedCostLine = z.strictObject({
  source: CostLineSource,
  name,
  amount: nonNegativeInputAmount,
});
export type ConfirmedCostLine = z.infer<typeof ConfirmedCostLine>;

/**
 * 精算ステップ 2 の要求の 1 行。行の並びをまるごと送り、配列の順が並び順になる。
 * 定期支出の行は recurringCostId で、pre_start の行は種類で指す（どちらも 1 精算に 1 行まで。schema §5.2）。
 * amount の null は未確定のまま。null にできるのは毎月変動と pre_start の行だけで、それはユースケースで確かめる。
 * 臨時固定費は追加するときに金額を必須とする（schema §5.2）
 */
export const CostLineInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("recurring_cost"),
    recurringCostId: entityId,
    amount: nonNegativeInputAmount.nullable(),
  }),
  z.strictObject({ kind: z.literal("adhoc"), name, amount: nonNegativeInputAmount }),
  z.strictObject({ kind: z.literal("pre_start"), amount: nonNegativeInputAmount.nullable() }),
]);
export type CostLineInput = z.infer<typeof CostLineInput>;
