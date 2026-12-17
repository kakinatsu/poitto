import { useEffect, useRef } from "react";
import { useSettingsHub } from "../state/settings/use-settings-hub";
import { SettingsHubView } from "../ui/settings-hub-view";
import type { NavTab } from "../ui/shell";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onQuickRecord?: () => void;
  readonly settlementNotice: boolean;
  readonly onNavigate: (to: string) => void;
  readonly onNotSetUp: () => Promise<void>;
};

const pathForTab = (tab: NavTab): string => {
  switch (tab) {
    case "home":
      return "/";
    case "records":
      return "/records";
    case "settlements":
      return "/settlements";
    case "settings":
      return "/settings";
  }
};

export const SettingsHubScreen = ({
  settlementNotice,
  onNavigate,
  onNotSetUp,
  onQuickRecord,
}: Props) => {
  const hub = useSettingsHub();
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  useEffect(() => {
    if (hub.state.kind === "not_set_up") {
      void onNotSetUpRef.current();
    }
  }, [hub.state.kind]);

  switch (hub.state.kind) {
    case "loading":
    case "not_set_up":
      return <LoadingView message="設定を読み込んでいます…" />;
    case "unavailable":
      return <UnavailableView message={hub.state.message} onRetry={() => void hub.refresh()} />;
    case "ready":
      return (
        <SettingsHubView
          payday={hub.state.settings.payday}
          pushEnabled={hub.state.settings.pushEnabled}
          sweepRule={hub.state.settings.sweepRule}
          budgetBoxes={hub.state.budgetBoxes}
          activeCategoryCount={hub.state.activeCategoryCount}
          archivedCategoryCount={hub.state.archivedCategoryCount}
          activeRecurringCostCount={hub.state.activeRecurringCostCount}
          archivedRecurringCostCount={hub.state.archivedRecurringCostCount}
          activeCardCount={hub.state.activeCardCount}
          archivedCardCount={hub.state.archivedCardCount}
          settlementNotice={settlementNotice}
          onNavigateTab={(tab) => onNavigate(pathForTab(tab))}
          onQuickRecord={onQuickRecord ?? (() => onNavigate("/"))}
          onOpenBudgetBoxes={() => onNavigate("/settings/budget-boxes")}
          onOpenRecurringCosts={() => onNavigate("/settings/recurring-costs")}
          onOpenCategories={() => onNavigate("/settings/categories")}
          onOpenCards={() => onNavigate("/settings/cards")}
          onOpenGeneral={() => onNavigate("/settings/general")}
          onOpenNotifications={() => onNavigate("/settings/notifications")}
        />
      );
  }
};
