// 設定ハブ画面（/settings）の要約データ取得（要件 §5.4、ui-design §6.8）
import useSWR from "swr";
import { ListCardsResponse } from "../../../contract/card";
import { ListCategoriesResponse } from "../../../contract/category";
import { GetPlanResponse } from "../../../contract/plan";
import { GetSettingsResponse } from "../../../contract/settings";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

export type SettingsHubData = GetSettingsResponse;

export type SettingsHubState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_set_up" }
  | { readonly kind: "unavailable"; readonly message: string }
  | {
      readonly kind: "ready";
      readonly settings: SettingsHubData;
      readonly planSurplus: number;
      readonly activeCategoryCount: number;
      readonly archivedCategoryCount: number;
      readonly activeCardCount: number;
      readonly archivedCardCount: number;
    };

const loadHub = async (): Promise<SettingsHubState> => {
  const [settingsResult, planResult, categoriesResult, cardsResult] = await Promise.all([
    call(() => api.settings.$get(), GetSettingsResponse),
    call(() => api.plan.$get(), GetPlanResponse),
    call(() => api.categories.$get(), ListCategoriesResponse),
    call(() => api.cards.$get(), ListCardsResponse),
  ]);

  if (
    (settingsResult.kind === "failed" && settingsResult.error.type === "NotSetUp") ||
    (planResult.kind === "failed" && planResult.error.type === "NotSetUp") ||
    (categoriesResult.kind === "failed" && categoriesResult.error.type === "NotSetUp") ||
    (cardsResult.kind === "failed" && cardsResult.error.type === "NotSetUp")
  ) {
    return { kind: "not_set_up" };
  }
  if (settingsResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(settingsResult) ?? "" };
  }
  if (planResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(planResult) ?? "" };
  }
  if (categoriesResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(categoriesResult) ?? "" };
  }
  if (cardsResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(cardsResult) ?? "" };
  }

  const categories = categoriesResult.value.categories;
  const activeCategoryCount = categories.filter((c) => !c.archived).length;
  const archivedCategoryCount = categories.length - activeCategoryCount;

  const cards = cardsResult.value.cards;
  const activeCardCount = cards.filter((c) => !c.archived).length;
  const archivedCardCount = cards.length - activeCardCount;

  return {
    kind: "ready",
    settings: settingsResult.value,
    planSurplus: planResult.value.surplus,
    activeCategoryCount,
    archivedCategoryCount,
    activeCardCount,
    archivedCardCount,
  };
};

export const useSettingsHub = () => {
  const { data: state = { kind: "loading" }, mutate } = useSWR<SettingsHubState>(
    "settings-hub",
    loadHub,
  );
  return {
    state,
    refresh: async () => {
      await mutate();
    },
  };
};
