import { z } from "zod";
import { nonNegativeInputAmount, positiveInputAmount } from "./amount";
import { dayOfMonth, month, plainDate, plainMonth, year } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/**
 * 一度に送れる定期支出の数の上限。家計で使う数を大きく超える値にして、巨大な入力だけを拒む。
 * アーカイブ済みの定期支出は送らなくてよいので、アーカイブが増えてもこの枠は埋まらない
 */
export const RECURRING_COSTS_MAX = 100;

/** まとめ払い積立の間隔（か月）。毎月は毎月定額／毎月変動を使うため 2 以上 */
export const INTERVAL_MONTHS_MIN = 2;
export const INTERVAL_MONTHS_MAX = 60;
export const intervalMonths = z.number().int().min(INTERVAL_MONTHS_MIN).max(INTERVAL_MONTHS_MAX);

const hasRequiredRenewalYear = (value: {
  readonly intervalMonths: number;
  readonly renewalYear: number | null;
}): boolean => 12 % value.intervalMonths === 0 || value.renewalYear !== null;

/** 定期支出の区分（schema §3.4、仮定 A3） */
export const CostGroup = z.enum(["living", "subscription", "debt_minimum", "other"]);
export type CostGroup = z.infer<typeof CostGroup>;

/** 発生パターン（要件 §4 用語） */
export const RecurringCostKind = z.enum(["fixed", "annual_reserve", "variable", "occasional"]);
export type RecurringCostKind = z.infer<typeof RecurringCostKind>;

// 発生パターンごとに持つ値が違う（domain-design §3.3、schema §3.4 の表全体の CHECK）
const commonShape = {
  name,
  costGroup: CostGroup,
  /** 引き落とし日（毎月の日 1〜31。まとめ払い積立は引き落とし月のこの日。schema §3.4） */
  chargeDay: dayOfMonth,
  /** アーカイブ済み（完済・解約。schema §3.4） */
  archived: z.boolean(),
};

const fixedShape = {
  kind: z.literal("fixed"),
  /** 1 サイクルあたりの既定額 */
  amount: nonNegativeInputAmount,
};

const annualReserveShape = {
  kind: z.literal("annual_reserve"),
  /** 1 回の引き落とし額 */
  chargeAmount: positiveInputAmount,
  /** 引き落としの間隔（2〜60 か月ごと） */
  intervalMonths,
  /** 基準となる引き落とし月（1〜12） */
  renewalMonth: month,
  /** 基準となる引き落とし年。intervalMonths が 12 の約数でないときは必須 */
  renewalYear: year.nullable(),
};

// 毎月変動・不定期の基準額は任意の目安額（schema §3.3）。null は目安なし
const variableShape = {
  kind: z.literal("variable"),
  referenceAmount: nonNegativeInputAmount.nullable(),
};

const occasionalShape = {
  kind: z.literal("occasional"),
  referenceAmount: nonNegativeInputAmount.nullable(),
};

/** 応答の定期支出。まとめ払い積立には、月割り積立額と次の引き落とし年月・日付を付ける（要件 §5.4） */
export const RecurringCost = z.discriminatedUnion("kind", [
  z.strictObject({ id: entityId, ...commonShape, ...fixedShape }),
  z
    .strictObject({
      id: entityId,
      ...commonShape,
      ...annualReserveShape,
      /** ceil(1 回の額 ÷ intervalMonths)（要件 §6 端数処理ルール） */
      installment: positiveInputAmount,
      /** 今日以降で最初の引き落とし年月（暦の範囲外なら null） */
      nextChargeMonth: plainMonth.nullable(),
      /** 今日以降で最初の引き落とし日（暦の範囲外なら null） */
      nextChargeDate: plainDate.nullable(),
    })
    .refine(hasRequiredRenewalYear),
  z.strictObject({ id: entityId, ...commonShape, ...variableShape }),
  z.strictObject({ id: entityId, ...commonShape, ...occasionalShape }),
]);
export type RecurringCost = z.infer<typeof RecurringCost>;

/** GET /api/recurring-costs。配列の順が並び順。アーカイブ済みも含む（件数の上限は無い） */
export const ListRecurringCostsResponse = z.strictObject({
  /** サーバー基準の今日（JST） */
  today: plainDate,
  recurringCosts: z.array(RecurringCost),
});
export type ListRecurringCostsResponse = z.infer<typeof ListRecurringCostsResponse>;

// 要求の 1 件。新しい定期支出は id を null にする
const requestId = { id: entityId.nullable() };

/** GET /api/recurring-costs/markdown。マスタの内容を、AI との相談に使う Markdown にしたもの */
export const RecurringCostsMarkdownResponse = z.strictObject({ markdown: z.string().min(1) });
export type RecurringCostsMarkdownResponse = z.infer<typeof RecurringCostsMarkdownResponse>;

/**
 * PUT /api/recurring-costs。使っている（アーカイブしていない）定期支出の一覧を送る。配列の順が並び順になる。
 * 新規・アーカイブ・アーカイブ済みを戻す・送らなかったものの扱いは、PUT /api/categories と同じ
 */
export const UpdateRecurringCostsRequest = z.strictObject({
  recurringCosts: z
    .array(
      z.discriminatedUnion("kind", [
        z.strictObject({ ...requestId, ...commonShape, ...fixedShape }),
        z
          .strictObject({ ...requestId, ...commonShape, ...annualReserveShape })
          .refine(hasRequiredRenewalYear),
        z.strictObject({ ...requestId, ...commonShape, ...variableShape }),
        z.strictObject({ ...requestId, ...commonShape, ...occasionalShape }),
      ]),
    )
    .max(RECURRING_COSTS_MAX),
});
export type UpdateRecurringCostsRequest = z.infer<typeof UpdateRecurringCostsRequest>;

export const UpdateRecurringCostsResponse = ListRecurringCostsResponse;
export type UpdateRecurringCostsResponse = z.infer<typeof UpdateRecurringCostsResponse>;
