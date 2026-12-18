// 画面全体の状態：セットアップ前か、ふだんの画面か（要件 §5.9）
import useSWR from "swr";
import { type Category, ListCategoriesResponse } from "../../../contract/category";
import { GetDashboardResponse } from "../../../contract/dashboard";
import { parseHttpDateToJstDate } from "../../format/date";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

/** screens に渡す型。screens は contract を直接 import しない（coding-guide §2.5） */
export type DashboardData = GetDashboardResponse;
export type ActiveCategory = Category;

export type AppState =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable"; readonly message: string }
  /** 初回セットアップがまだ。ほかの画面は使えない（要件 §5.9）。today は 409 応答の Date ヘッダー由来の JST 暦日 */
  | { readonly kind: "not_set_up"; readonly today: string | null }
  | {
      readonly kind: "ready";
      readonly dashboard: DashboardData;
      /** 使っている（アーカイブしていない）カテゴリ。並び順は API の順。0 件のこともある */
      readonly categories: readonly ActiveCategory[];
    };

const load = async (): Promise<AppState> => {
  const header: { date: string | null } = { date: null };
  const dashboard = await call(async () => {
    const res = await api.dashboard.$get();
    header.date = res.headers.get("date");
    return res;
  }, GetDashboardResponse);
  if (dashboard.kind === "failed" && dashboard.error.type === "NotSetUp") {
    return {
      kind: "not_set_up",
      today: header.date === null ? null : parseHttpDateToJstDate(header.date),
    };
  }
  if (dashboard.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(dashboard) ?? "" };
  }
  const categories = await call(() => api.categories.$get(), ListCategoriesResponse);
  if (categories.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(categories) ?? "" };
  }
  const active = categories.value.categories.filter((category) => !category.archived);
  return { kind: "ready", dashboard: dashboard.value, categories: active };
};

/**
 * SWR で読み込む。refresh は、今の表示を残したままバックグラウンドで読み直す（支出を記録した後など）。
 * 読み込み中の表示に戻すと、入力欄やシート操作が途切れるため（ui-design §5.3）
 */
export const useAppState = () => {
  const { data: state = { kind: "loading" }, mutate } = useSWR<AppState>("app-state", load);
  const refresh = async () => {
    await mutate();
  };

  return {
    state,
    refresh,
  };
};
