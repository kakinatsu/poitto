// 設定ハブ画面（/settings）の要約データ取得（要件 §5.4、ui-design §6.8）
import useSWR from "swr";
import { type BudgetBox, ListBudgetBoxesResponse } from "../../../contract/budget-box";
import { ListCardsResponse } from "../../../contract/card";
import { ListCategoriesResponse } from "../../../contract/category";
import { ListRecurringCostsResponse } from "../../../contract/recurring-cost";
import { GetSettingsResponse } from "../../../contract/settings";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

export type SettingsHubData = GetSettingsResponse;
export type SettingsHubBudgetBox = BudgetBox;

export type SettingsHubState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_set_up" }
  | { readonly kind: "unavailable"; readonly message: string }
  | {
      readonly kind: "ready";
      readonly settings: SettingsHubData;
      readonly budgetBoxes: readonly SettingsHubBudgetBox[];
      readonly activeCategoryCount: number;
      readonly archivedCategoryCount: number;
      readonly activeRecurringCostCount: number;
      readonly archivedRecurringCostCount: number;
      readonly activeCardCount: number;
      readonly archivedCardCount: number;
    };

const loadHub = async (): Promise<SettingsHubState> => {
  const [settingsResult, budgetBoxesResult, categoriesResult, recurringCostsResult, cardsResult] =
    await Promise.all([
      call(() => api.settings.$get(), GetSettingsResponse),
      call(() => api["budget-boxes"].$get(), ListBudgetBoxesResponse),
      call(() => api.categories.$get(), ListCategoriesResponse),
      call(() => api["recurring-costs"].$get(), ListRecurringCostsResponse),
      call(() => api.cards.$get(), ListCardsResponse),
    ]);

  if (
    (settingsResult.kind === "failed" && settingsResult.error.type === "NotSetUp") ||
    (budgetBoxesResult.kind === "failed" && budgetBoxesResult.error.type === "NotSetUp") ||
    (categoriesResult.kind === "failed" && categoriesResult.error.type === "NotSetUp") ||
    (recurringCostsResult.kind === "failed" && recurringCostsResult.error.type === "NotSetUp") ||
    (cardsResult.kind === "failed" && cardsResult.error.type === "NotSetUp")
  ) {
    return { kind: "not_set_up" };
  }
  if (settingsResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(settingsResult) ?? "" };
  }
  if (budgetBoxesResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(budgetBoxesResult) ?? "" };
  }
  if (categoriesResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(categoriesResult) ?? "" };
  }
  if (recurringCostsResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(recurringCostsResult) ?? "" };
  }
  if (cardsResult.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(cardsResult) ?? "" };
  }

  const categories = categoriesResult.value.categories;
  const activeCategoryCount = categories.filter((c) => !c.archived).length;
  const archivedCategoryCount = categories.length - activeCategoryCount;

  const costs = recurringCostsResult.value.recurringCosts;
  const activeRecurringCostCount = costs.filter((c) => !c.archived).length;
  const archivedRecurringCostCount = costs.length - activeRecurringCostCount;

  const cards = cardsResult.value.cards;
  const activeCardCount = cards.filter((c) => !c.archived).length;
  const archivedCardCount = cards.length - activeCardCount;

  return {
    kind: "ready",
    settings: settingsResult.value,
    budgetBoxes: budgetBoxesResult.value.budgetBoxes,
    activeCategoryCount,
    archivedCategoryCount,
    activeRecurringCostCount,
    archivedRecurringCostCount,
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
