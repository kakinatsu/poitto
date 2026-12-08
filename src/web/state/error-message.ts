// 失敗を、利用者に見せる文にする。何をすれば直るかまで書く（要件 §7、操作者が迷わないこと）
import type { ApiError, TotalLimitScope } from "../../contract/error";
import type { CallResult } from "./call";

const TOTAL_LIMIT_TEXT = {
  cycle_expenses: "今のサイクルの支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  week_expenses: "今週の支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  cycle_top_ups: "今のサイクルの途中補充の合計が上限（1兆円）を超えます。金額を確かめてください。",
  master: "定期支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
  step2: "精算の定期支出の合計が上限（1兆円）を超えます。金額を確かめてください。",
} as const satisfies Record<TotalLimitScope, string>;

const apiErrorMessage = (error: ApiError): string => {
  switch (error.type) {
    case "InvalidRequest":
      return "入力の形が正しくありません。金額は 1 円以上 1 億円以下の整数で入れてください。";
    case "Unauthorized":
      return "ログインの期限が切れました。ページを再読み込みしてください。";
    case "NotFound":
      return "対象が見つかりません。ページを再読み込みしてください。";
    case "OccurredOnOutOfRange":
      return "日付は今のサイクルの開始日から今日までの間で選んでください。";
    case "NotSetUp":
      return "初回セットアップがまだです。ページを再読み込みしてください。";
    case "AlreadySetUp":
      return "初回セットアップは済んでいます。ページを再読み込みしてください。";
    case "CategoryArchived":
    case "ActiveCategoryMissing":
    case "CategoriesChanged":
      return "カテゴリの一覧が古くなっています。ページを再読み込みしてください。";
    case "ActiveRecurringCostMissing":
    case "RecurringCostsChanged":
      return "定期支出の一覧が古くなっています。ページを再読み込みしてください。";
    case "CategoryNameDuplicated":
      return `「${error.name}」は同じ名前のカテゴリがあります。別の名前にしてください。`;
    case "AboveTotalLimit":
      return TOTAL_LIMIT_TEXT[error.scope];
    case "DefaultCategoryNotSet":
    case "ShortcutDefaultCategoryArchived":
    case "ExternalTotalChanged":
    case "SettlementNotReady":
    case "NotLatest":
    case "NextCycleNotEmpty":
    case "CompleteConflict":
    case "UndoConflict":
      return "この画面では起きないはずの失敗です。ページを再読み込みしてください。";
    case "InternalError":
      return "サーバーで問題が起きました。少し待ってから、もう一度試してください。";
  }
};

/** 失敗した呼び出しの文。成功なら null */
export const failureMessage = (result: CallResult<unknown>): string | null => {
  switch (result.kind) {
    case "ok":
      return null;
    case "failed":
      return apiErrorMessage(result.error);
    case "unreachable":
      return "サーバーとやりとりできませんでした。通信を確かめて、ページを再読み込みしてください（ログインの期限切れでも起きます）。";
  }
};
