// 失敗を、利用者に見せる文と UI 表示パターン（ui-design §5.2）へ対応づける
import type { ApiError, CompletionError, TotalLimitScope } from "../../contract/error";
import { formatDate } from "../format/date";
import { formatYen } from "../format/yen";
import type { CallResult } from "./call";

const TOTAL_LIMIT_TEXT = {
  cycle_expenses: "今のサイクルの支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  week_expenses: "今週の支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  cycle_top_ups: "今のサイクルの途中補充の合計が上限（1兆円）を超えます。金額を確かめてください。",
  master: "定期支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  step2: "精算の定期支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
} as const satisfies Record<TotalLimitScope, string>;

const UNREACHABLE_MESSAGE =
  "サーバーとやりとりできませんでした。通信を確かめて、ページを再読み込みしてください（ログインの期限切れでも起きます）。";

/** 精算を確定できない理由の 1 項目（ui-design §5.2 パターン 3） */
export type BlockingErrorItem = {
  readonly message: string;
  readonly targetStep: 1 | 2 | 3 | 4 | null;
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
    case "DebitBalanceMissing":
      return { message: "デビット口座の精算時実残高が未入力です（Step 3）。", targetStep: 3 };
    case "DebitBalanceStale":
      return {
        message:
          "実残高の入力後にデビット支出または途中補充が変更されました。入れ直してください（Step 3）。",
        targetStep: 3,
      };
    case "ExternalMissing":
      return { message: "外部払いの実績が未確定です（Step 4）。", targetStep: 4 };
    case "ExternalTotalChanged":
      return {
        message: `外部払いの日次入力合計が ${formatYen(error.latest)} に変わっています。Step 4 で確定し直してください。`,
        targetStep: 4,
      };
    case "CycleMismatch":
      return {
        message: "別の操作で精算状態が変わりました。ページを再読み込みして確認してください。",
        targetStep: null,
      };
    case "LowVariableNotAcknowledged":
    case "SamePayPeriodNotAcknowledged":
      return null;
  }
};

/**
 * 精算の確定不可理由一覧（`SettlementNotReady.errors` および `preview.kind === "not_ready"`）を分類する。
 * 修正が必要な理由が 1 件でもあれば一括リスト（`blocking_list`）を優先し、
 * 確認が必要な理由（低い変動費・同一給料期間）だけが残った場合のみ確認ダイアログ（`confirm`）にする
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
  if (lowVariableWarnings.length > 0 || samePayPeriod) {
    return { pattern: "confirm", lowVariableWarnings, samePayPeriod };
  }
  return {
    pattern: "unavailable",
    message: "精算状態の確認に失敗しました。ページを再読み込みしてください。",
  };
};

/** すでに同意済みのフラグを保持したまま、新しい同意を加える（ui-design §5.2 パターン 4・§6.6） */
export const mergeAcknowledged = (
  current: SettlementAcknowledged,
  confirmed: { readonly lowVariable?: boolean; readonly samePayPeriod?: boolean },
): SettlementAcknowledged => ({
  lowVariable: current.lowVariable || confirmed.lowVariable === true,
  samePayPeriod: current.samePayPeriod || confirmed.samePayPeriod === true,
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
    case "NotFound":
      return {
        pattern: "banner",
        message: "対象が見つかりません。ページを再読み込みしてください。",
        reloadRecommended: true,
      };
    case "ExternalTotalChanged":
      return {
        pattern: "banner",
        message: `外部払いの日次入力合計が ${formatYen(error.latest)} に変わっています。内容を確認して確定し直してください。`,
        reloadRecommended: false,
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
          "次のサイクルにすでに支出または途中補充があるため取り消せません。今月の臨時収入・臨時固定費で調整してください。",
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
