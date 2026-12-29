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

  return (
    <DashboardView
      cycleStartedOn={dashboard.cycleStartedOn}
      settlementTargetDate={dashboard.settlementTargetDate}
      boxes={dashboard.boxes}
      fromSavingsTotal={dashboard.fromSavingsTotal}
      settlementDue={dashboard.settlementDue}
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
