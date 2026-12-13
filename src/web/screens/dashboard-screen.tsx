import { useState } from "react";
import type { ActiveCategory, DashboardData } from "../state/session/use-app-state";
import { DashboardView } from "../ui/dashboard-view";
import type { NavTab } from "../ui/shell";
import { QuickRecordScreen } from "./quick-record-screen";

type Props = {
  readonly dashboard: DashboardData;
  readonly categories: readonly ActiveCategory[];
  readonly onRecorded: () => Promise<void>;
  readonly onNavigate: (to: string) => void;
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

export const DashboardScreen = ({ dashboard, categories, onRecorded, onNavigate }: Props) => {
  const [sheetOpen, setSheetOpen] = useState(false);

  const nameOf = new Map(categories.map((category) => [category.id, category.name]));

  return (
    <DashboardView
      cycleStartedOn={dashboard.cycleStartedOn}
      settlementTargetDate={dashboard.settlementTargetDate}
      spendableRemaining={dashboard.spendableRemaining}
      pace={dashboard.pace}
      debitBalance={dashboard.debitTheoreticalBalance}
      external={dashboard.external}
      categoryLimits={dashboard.categoryRemaining.map((limit) => ({
        id: limit.categoryId,
        name: nameOf.get(limit.categoryId) ?? "",
        limit: limit.cycleLimit,
        remaining: limit.remaining,
        over: limit.over,
      }))}
      dailyCap={dashboard.dailyCap}
      onNavigateTab={(tab) => onNavigate(pathForTab(tab))}
      onOpenQuickRecord={() => setSheetOpen(true)}
      onOpenSettlement={() => onNavigate("/settlement/wizard")}
      quickRecordSheet={
        <QuickRecordScreen
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          dashboard={dashboard}
          categories={categories}
          onRecorded={onRecorded}
          onNavigate={onNavigate}
        />
      }
    />
  );
};
