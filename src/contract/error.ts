import { z } from "zod";
import { nonNegativeInputAmount, signedAmount } from "./amount";
import { plainDate } from "./calendar";
import { entityId } from "./id";
import { name } from "./text";

/** 低い変動費の確認が要る行（要件 §5.3-2、domain-design §3.3） */
export const LowVariableWarning = z.strictObject({
  recurringCostId: entityId,
  name,
  amount: nonNegativeInputAmount,
  previous: nonNegativeInputAmount,
});
export type LowVariableWarning = z.infer<typeof LowVariableWarning>;

/** 精算を確定できない理由（domain-design §3.5 の CompletionError） */
export const CompletionError = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("CycleMismatch") }),
  z.strictObject({ type: z.literal("SalaryMissing") }),
  z.strictObject({ type: z.literal("CostLineUnconfirmed"), name }),
  z.strictObject({ type: z.literal("CostTotalOutOfRange") }),
  z.strictObject({ type: z.literal("VariableBudgetOutOfRange") }),
  z.strictObject({ type: z.literal("BalancesMissing") }),
  z.strictObject({ type: z.literal("BalancesStale") }),
  z.strictObject({ type: z.literal("BalancesCardsChanged") }),
  z.strictObject({
    type: z.literal("LowVariableNotAcknowledged"),
    warnings: z.array(LowVariableWarning).min(1),
  }),
  z.strictObject({ type: z.literal("SamePayPeriodNotAcknowledged") }),
  z.strictObject({
    type: z.literal("UnrecordedNotAcknowledged"),
    unrecordedAmount: signedAmount,
  }),
]);
export type CompletionError = z.infer<typeof CompletionError>;

/** 合計の上限（1兆円）を超えた合計の種類（要件 §6 合計の上限、domain-design §8） */
export const TotalLimitScope = z.enum([
  /** 1 サイクルの日次支出の合計 */
  "cycle_expenses",
  /** 1 暦週（月〜日、発生日で数える）の日次支出の合計 */
  "week_expenses",
  /** 予算マスタの、下書きで確定済みになる額の合計 */
  "master",
  /** 精算ステップ 2 の行の合計 */
  "step2",
]);
export type TotalLimitScope = z.infer<typeof TotalLimitScope>;

/** 見つからなかった対象 */
export const NotFoundResource = z.enum([
  "expense",
  "budget_box",
  "category",
  "recurring_cost",
  "card",
  "settlement_draft",
  "settlement",
  "transfer",
  "push_subscription",
  "cycle",
]);
export type NotFoundResource = z.infer<typeof NotFoundResource>;

/**
 * 失敗の応答の中身（domain-design §8）。状態コードとの対応は api で決める
 */
export const ApiError = z.discriminatedUnion("type", [
  /** 400：入力の形が不正（Zod の検証に失敗、または契約では防げない一覧の不整合） */
  z.strictObject({
    type: z.literal("InvalidRequest"),
    issues: z.array(
      z.strictObject({
        path: z.array(z.union([z.string(), z.number()])),
        message: z.string(),
      }),
    ),
  }),
  /** 401：ショートカットのトークン、または Access の JWT が無い・誤り */
  z.strictObject({ type: z.literal("Unauthorized") }),
  /** 404 */
  z.strictObject({ type: z.literal("NotFound"), resource: NotFoundResource }),
  /** 422：発生日が今のサイクルの開始日〜今日の外（要件 §5.2） */
  z.strictObject({
    type: z.literal("OccurredOnOutOfRange"),
    earliest: plainDate,
    latest: plainDate,
  }),
  /** 409：初回セットアップがまだ（要件 §5.9） */
  z.strictObject({ type: z.literal("NotSetUp") }),
  /** 409 */
  z.strictObject({ type: z.literal("AlreadySetUp") }),
  /** 409：初回セットアップで合意した開始日と、届いた日とで、初回サイクルの精算目安日が変わる */
  z.strictObject({ type: z.literal("FirstCycleChanged") }),
  /** 422：ショートカットでカテゴリを省略したが、既定カテゴリが無い（schema §8 Q3） */
  z.strictObject({ type: z.literal("DefaultCategoryNotSet") }),
  /** 422 */
  z.strictObject({ type: z.literal("CategoryArchived") }),
  /** 422：カテゴリの名前が、ほかのカテゴリ（アーカイブ済みを含む）と同じ（schema §3.3） */
  z.strictObject({ type: z.literal("CategoryNameDuplicated"), name }),
  /** 409：使っているカテゴリを送っていない。画面が古い一覧を持っている（domain-design §7.1） */
  z.strictObject({ type: z.literal("ActiveCategoryMissing"), categoryId: entityId }),
  /** 409：一覧を読んで確かめた後に、別の更新で一覧が変わった。読み直してからやり直す（domain-design §7.2.1） */
  z.strictObject({ type: z.literal("CategoriesChanged") }),
  /** 409：使っている定期支出を送っていない */
  z.strictObject({ type: z.literal("ActiveRecurringCostMissing"), recurringCostId: entityId }),
  /** 409：読み取り後に別の更新が入った */
  z.strictObject({ type: z.literal("RecurringCostsChanged") }),
  /** 409：予算の枠の更新で、読み取り後に別の更新が入った（domain-design §7.2.1） */
  z.strictObject({ type: z.literal("BudgetBoxesChanged") }),
  /** 409：使っているカードを送っていない */
  z.strictObject({ type: z.literal("ActiveCardMissing"), cardId: entityId }),
  /** 409：カードの更新で、読み取り後に別の更新が入った */
  z.strictObject({ type: z.literal("CardsChanged") }),
  /** 422：カードの名前が、ほかのカード（アーカイブ済みを含む）と同じ（schema §3.5） */
  z.strictObject({ type: z.literal("CardNameDuplicated"), name }),
  /** 409：精算ステップ 3 で送ったカードの組が、今の使用中のカードの組と一致しない（domain-design §7.3.4） */
  z.strictObject({ type: z.literal("CardSetChanged") }),
  /** 422：支出の修正で、修正後の支出額とポイントがどちらも 0 になる（domain-design §7.4） */
  z.strictObject({ type: z.literal("NothingSpent") }),
  /** 422：ショートカットの既定カテゴリはアーカイブできない（schema §8 Q5） */
  z.strictObject({ type: z.literal("ShortcutDefaultCategoryArchived") }),
  /** 422：合計の上限を超える入力。その入力を受け付けない（要件 §6 合計の上限） */
  z.strictObject({ type: z.literal("AboveTotalLimit"), scope: TotalLimitScope }),
  /**
   * 精算を確定できない。理由はすべて返す（domain-design §9）。
   * 状態コードは、409 の種類（今の状態との食い違い・確認待ち）が 1 つでもあれば 409、無ければ 422（domain-design §8）
   */
  z.strictObject({
    type: z.literal("SettlementNotReady"),
    errors: z.array(CompletionError).min(1),
  }),
  /** 409：取り消せるのは直近の精算だけ（要件 §5.3-5） */
  z.strictObject({ type: z.literal("NotLatest") }),
  /** 409：次のサイクルに支出がある（要件 §5.3-5） */
  z.strictObject({ type: z.literal("NextCycleNotEmpty") }),
  /** 409：確定のバッチの途中で、別の書き込みが割り込んだ（domain-design §6.1） */
  z.strictObject({ type: z.literal("CompleteConflict") }),
  /** 409：取り消しのバッチの途中で、別の書き込みが割り込んだ */
  z.strictObject({ type: z.literal("UndoConflict") }),
  /** 500 */
  z.strictObject({ type: z.literal("InternalError") }),
]);
export type ApiError = z.infer<typeof ApiError>;

/** 失敗したときの応答の本文 */
export const ErrorResponse = z.strictObject({ error: ApiError });
export type ErrorResponse = z.infer<typeof ErrorResponse>;
