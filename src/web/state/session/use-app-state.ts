// 画面全体の状態：セットアップ前か、カテゴリの登録待ちか、ふだんの画面か（要件 §5.9）
import { useCallback, useEffect, useState } from "react";
import { type Category, ListCategoriesResponse } from "../../../contract/category";
import { GetDashboardResponse } from "../../../contract/dashboard";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

export type AppState =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable"; readonly message: string }
  /** 初回セットアップがまだ。ほかの画面は使えない（要件 §5.9） */
  | { readonly kind: "not_set_up" }
  /** セットアップは済んだが、使っているカテゴリが 1 つも無い。支出を記録できないので、先に登録へ案内する */
  | { readonly kind: "needs_categories"; readonly externalLabel: string }
  | {
      readonly kind: "ready";
      readonly dashboard: GetDashboardResponse;
      /** 使っている（アーカイブしていない）カテゴリ。並び順は API の順 */
      readonly categories: readonly Category[];
    };

const load = async (): Promise<AppState> => {
  const dashboard = await call(() => api.dashboard.$get(), GetDashboardResponse);
  if (dashboard.kind === "failed" && dashboard.error.type === "NotSetUp") {
    return { kind: "not_set_up" };
  }
  if (dashboard.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(dashboard) ?? "" };
  }
  const categories = await call(() => api.categories.$get(), ListCategoriesResponse);
  if (categories.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(categories) ?? "" };
  }
  const active = categories.value.categories.filter((category) => !category.archived);
  return active.length === 0
    ? { kind: "needs_categories", externalLabel: dashboard.value.external.label }
    : { kind: "ready", dashboard: dashboard.value, categories: active };
};

/**
 * 最初に 1 回読み込む。refresh は、今の表示を残したまま読み直す（支出を記録した後など）。
 * 読み込み中の表示に戻すと、入力欄が一瞬消えて操作が途切れるため
 */
export const useAppState = () => {
  const [state, setState] = useState<AppState>({ kind: "loading" });
  const refresh = useCallback(async () => {
    setState(await load());
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { state, refresh };
};
