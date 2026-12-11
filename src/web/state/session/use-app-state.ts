// 画面全体の状態：セットアップ前か、カテゴリの登録待ちか、ふだんの画面か（要件 §5.9）
import { useState } from "react";
import useSWR from "swr";
import { type Category, ListCategoriesResponse } from "../../../contract/category";
import { GetDashboardResponse } from "../../../contract/dashboard";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

/** screens に渡す型。screens は contract を直接 import しない（coding-guide §2.5） */
export type DashboardData = GetDashboardResponse;
export type ActiveCategory = Category;

type Loaded =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable"; readonly message: string }
  /** 初回セットアップがまだ。ほかの画面は使えない（要件 §5.9） */
  | { readonly kind: "not_set_up" }
  | {
      readonly kind: "ready";
      readonly dashboard: DashboardData;
      /** 使っている（アーカイブしていない）カテゴリ。並び順は API の順。0 件のこともある */
      readonly categories: readonly ActiveCategory[];
    };

/**
 * 画面全体の状態。ready のうち、カテゴリの登録を出すときは categorySetup が true になる。
 * 要件 §5.9：セットアップの後はカテゴリの登録へ案内するが、スキップして後から登録してもよい
 */
export type AppState =
  | Exclude<Loaded, { readonly kind: "ready" }>
  | (Extract<Loaded, { readonly kind: "ready" }> & { readonly categorySetup: boolean });

const load = async (): Promise<Loaded> => {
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
  return { kind: "ready", dashboard: dashboard.value, categories: active };
};

/**
 * SWR で読み込む。refresh は、今の表示を残したままバックグラウンドで読み直す（支出を記録した後など）。
 * 読み込み中の表示に戻すと、入力欄やシート操作が途切れるため（ui-design §5.3）
 */
export const useAppState = () => {
  const { data: loaded = { kind: "loading" }, mutate } = useSWR<Loaded>("app-state", load);
  /** auto：カテゴリが 0 件なら登録を出す。skipped：利用者が「あとで」を選んだ */
  const [categorySetup, setCategorySetup] = useState<"auto" | "skipped">("auto");
  const refresh = async () => {
    await mutate();
  };

  const state: AppState =
    loaded.kind === "ready"
      ? {
          ...loaded,
          categorySetup: categorySetup === "auto" && loaded.categories.length === 0,
        }
      : loaded;

  return {
    state,
    refresh,
    /** カテゴリを登録した後。一覧を読み直し、ダッシュボードに戻る */
    categoriesSaved: async () => {
      await refresh();
      setCategorySetup("skipped");
    },
    skipCategorySetup: () => setCategorySetup("skipped"),
  };
};
