// 失敗を、利用者に見せる文と UI 表示パターン（ui-design §5.2）へ対応づける
import type { ApiError, CompletionError, TotalLimitScope } from "../../contract/error";
import { formatDate } from "../format/date";
import type { CallResult } from "./call";

const TOTAL_LIMIT_TEXT = {
  cycle_expenses: "今のサイクルの支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  week_expenses: "今週の支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  master: "定期支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  step2: "精算の定期支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
} as const satisfies Record<TotalLimitScope, string>;

/** 初回セットアップの途中で日付が変わり、初回サイクルの精算目安日が変わった（FirstCycleChanged） */
export const FIRST_CYCLE_CHANGED_MESSAGE =
  "途中で日付が変わり、次の精算目安日が変わりました。5 問目の額を計算し直したので、確かめてから進んでください。";

const UNREACHABLE_MESSAGE =
  "サーバーとやりとりできませんでした。通信を確かめて、ページを再読み込みしてください（ログインの期限切れでも起きます）。";

/** 精算を確定できない理由の 1 項目（ui-design §5.2 パターン 3） */
export type BlockingErrorItem = {
  readonly message: string;
  readonly targetStep: 1 | 2 | 3 | null;
};

/** 低い変動費の確認が要る項目（contract/error.ts の LowVariableWarning に対応） */
export type LowVariableItem = {
  readonly recurringCostId: number;
  readonly name: string;
  readonly amount: number;
  readonly previous: number;
};

/** 精算確定時の確認済みフラグ（ui-design §5.2 パターン 4・§6.6） */
export type SettlementAcknowledged = {
  readonly lowVariable: boolean;
  readonly samePayPeriod: boolean;
  readonly unrecorded: boolean;
};

/** エラー表示・状態遷移の 5 パターン＋回復（ui-design §5.2） */
export type UiErrorAction =
  | { readonly pattern: "inline"; readonly message: string }
  | {
      readonly pattern: "banner";
      readonly message: string;
      readonly reloadRecommended: boolean;
    }
  | { readonly pattern: "blocking_list"; readonly items: readonly BlockingErrorItem[] }
  | {
      readonly pattern: "confirm";
      readonly lowVariableWarnings: readonly LowVariableItem[];
      readonly samePayPeriod: boolean;
      readonly unrecordedAmount: number | null;
    }
  | { readonly pattern: "transition"; readonly to: "/setup" | "/" }
  | { readonly pattern: "unavailable"; readonly message: string };

const toBlockingItem = (error: CompletionError): BlockingErrorItem | null => {
  switch (error.type) {
    case "SalaryMissing":
      return { message: "今月の給料が未入力です（Step 1）。", targetStep: 1 };
    case "CostLineUnconfirmed":
      return { message: `定期支出「${error.name}」が未確定です（Step 2）。`, targetStep: 2 };
    case "CostTotalOutOfRange":
      return {
        message: "定期支出・臨時固定費の合計が上限（1兆円）を超えています（Step 2）。",
        targetStep: 2,
      };
    case "VariableBudgetOutOfRange":
      return {
        message: "次のサイクルの変動費枠が上限（1兆円）を超えています。設定を見直してください。",
        targetStep: null,
      };
    case "BalancesMissing":
      return { message: "残高とカードの未払いが未入力です（Step 3）。", targetStep: 3 };
    case "BalancesStale":
      return {
        message: "残高の入力後に支出が変更されました。入れ直してください（Step 3）。",
        targetStep: 3,
      };
    case "BalancesCardsChanged":
      return {
        message: "残高の入力後に使っているカードが変わりました。入れ直してください（Step 3）。",
        targetStep: 3,
      };
    case "CycleMismatch":
      return {
        message: "別の操作で精算状態が変わりました。ページを再読み込みして確認してください。",
        targetStep: null,
      };
    case "LowVariableNotAcknowledged":
    case "SamePayPeriodNotAcknowledged":
    case "UnrecordedNotAcknowledged":
      return null;
  }
};

/**
 * 精算の確定不可理由一覧（`SettlementNotReady.errors` および `preview.kind === "not_ready"`）を分類する。
 * 修正が必要な理由が 1 件でもあれば一括リスト（`blocking_list`）を優先し、
 * 確認が必要な理由（低い変動費・同一給料期間・記録漏れ）だけが残った場合のみ確認ダイアログ（`confirm`）にする
 */
export const classifyCompletionErrors = (
  errors: readonly CompletionError[],
): Extract<UiErrorAction, { readonly pattern: "blocking_list" | "confirm" | "unavailable" }> => {
  const items = errors.flatMap((error) => {
    const item = toBlockingItem(error);
    return item === null ? [] : [item];
  });
  if (items.length > 0) {
    return { pattern: "blocking_list", items };
  }
  const lowVariableWarnings = errors.flatMap((error) =>
    error.type === "LowVariableNotAcknowledged" ? error.warnings : [],
  );
  const samePayPeriod = errors.some((error) => error.type === "SamePayPeriodNotAcknowledged");
  const unrecorded = errors.find((error) => error.type === "UnrecordedNotAcknowledged");
  const unrecordedAmount = unrecorded ? unrecorded.unrecordedAmount : null;
  if (lowVariableWarnings.length > 0 || samePayPeriod || unrecordedAmount !== null) {
    return { pattern: "confirm", lowVariableWarnings, samePayPeriod, unrecordedAmount };
  }
  return {
    pattern: "unavailable",
    message: "精算状態の確認に失敗しました。ページを再読み込みしてください。",
  };
};

/** すでに同意済みのフラグを保持したまま、新しい同意を加える（ui-design §5.2 パターン 4・§6.6） */
export const mergeAcknowledged = (
  current: SettlementAcknowledged,
  confirmed: {
    readonly lowVariable?: boolean;
    readonly samePayPeriod?: boolean;
    readonly unrecorded?: boolean;
  },
): SettlementAcknowledged => ({
  lowVariable: current.lowVariable || confirmed.lowVariable === true,
  samePayPeriod: current.samePayPeriod || confirmed.samePayPeriod === true,
  unrecorded: current.unrecorded || confirmed.unrecorded === true,
});

const classifyApiError = (error: ApiError): UiErrorAction => {
  switch (error.type) {
    case "InvalidRequest":
      return {
        pattern: "inline",
        message: "入力の形が正しくありません。金額や文字数を確かめてください。",
      };
    case "OccurredOnOutOfRange":
      return {
        pattern: "inline",
        message: `日付は ${formatDate(error.earliest)}〜${formatDate(error.latest)} の間で選んでください。`,
      };
    case "NothingSpent":
      return {
        pattern: "inline",
        message: "支出額とポイントの合計は 1 円以上にしてください。",
      };
    case "AboveTotalLimit":
      return {
        pattern: "banner",
        message: TOTAL_LIMIT_TEXT[error.scope],
        reloadRecommended: false,
      };
    case "CategoryNameDuplicated":
      return {
        pattern: "banner",
        message: `「${error.name}」は同じ名前のカテゴリがあります。別の名前にしてください。`,
        reloadRecommended: false,
      };
    case "CardNameDuplicated":
      return {
        pattern: "banner",
        message: `「${error.name}」は同じ名前のカードがあります。別の名前にしてください。`,
        reloadRecommended: false,
      };
    case "ShortcutDefaultCategoryArchived":
      return {
        pattern: "banner",
        message:
          "ショートカットの既定カテゴリに設定されているためアーカイブできません。先に設定画面で既定カテゴリを変更してください。",
        reloadRecommended: false,
      };
    case "DefaultCategoryNotSet":
      return {
        pattern: "banner",
        message: "ショートカットの既定カテゴリが設定されていません。設定画面で指定してください。",
        reloadRecommended: false,
      };
    case "BudgetBoxesChanged":
      return {
        pattern: "banner",
        message: "予算の枠が古くなっています。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "CategoryArchived":
    case "ActiveCategoryMissing":
    case "CategoriesChanged":
      return {
        pattern: "banner",
        message: "カテゴリの一覧が古くなっています。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "ActiveRecurringCostMissing":
    case "RecurringCostsChanged":
      return {
        pattern: "banner",
        message: "定期支出の一覧が古くなっています。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "ActiveCardMissing":
    case "CardsChanged":
      return {
        pattern: "banner",
        message: "カードの一覧が古くなっています。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "CardSetChanged":
      return {
        pattern: "banner",
        message: "使っているカードの組が変わっています。ページを再読み込みして入れ直してください。",
        reloadRecommended: true,
      };
    case "NotFound":
      return {
        pattern: "banner",
        message: "対象が見つかりません。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "NotLatest":
      return {
        pattern: "banner",
        message: "直近の精算ではないため取り消せません。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "NextCycleNotEmpty":
      return {
        pattern: "banner",
        message:
          "次のサイクルにすでに支出があるため取り消せません。今月の臨時収入・臨時固定費で調整してください。",
        reloadRecommended: false,
      };
    case "CompleteConflict":
    case "UndoConflict":
      return {
        pattern: "banner",
        message: "別の更新と重なりました。ページを再読み込みして、もう一度試してください。",
        reloadRecommended: true,
      };
    case "SettlementNotReady":
      return classifyCompletionErrors(error.errors);
    case "NotSetUp":
      return { pattern: "transition", to: "/setup" };
    case "AlreadySetUp":
      return { pattern: "transition", to: "/" };
    case "FirstCycleChanged":
      return { pattern: "banner", message: FIRST_CYCLE_CHANGED_MESSAGE, reloadRecommended: false };
    case "Unauthorized":
      return {
        pattern: "unavailable",
        message: "ログインの期限が切れました。ページを再読み込みしてください。",
      };
    case "InternalError":
      return {
        pattern: "unavailable",
        message: "サーバーで問題が起きました。少し待ってから、もう一度試してください。",
      };
  }
};

/** 失敗した呼び出しを UI の 5 パターン＋回復のいずれかに分類する（ui-design §5.2） */
export const classifyFailure = (
  result: Exclude<CallResult<unknown>, { readonly kind: "ok" }>,
): UiErrorAction => {
  switch (result.kind) {
    case "failed":
      return classifyApiError(result.error);
    case "unreachable":
      return { pattern: "unavailable", message: UNREACHABLE_MESSAGE };
  }
};

/** 失敗した呼び出しの単一エラー文。成功なら null（単一行表示・既存呼び出し用） */
export const failureMessage = (result: CallResult<unknown>): string | null => {
  if (result.kind === "ok") {
    return null;
  }
  const action = classifyFailure(result);
  switch (action.pattern) {
    case "inline":
    case "banner":
    case "unavailable":
      return action.message;
    case "blocking_list":
      return action.items.map((item) => item.message).join(" ");
    case "confirm":
      return "確定前に確認が必要です。内容を確認してもう一度実行してください。";
    case "transition":
      return action.to === "/setup"
        ? "初回セットアップがまだです。ページを再読み込みしてください。"
        : "初回セットアップは済んでいます。ページを再読み込みしてください。";
  }
};
