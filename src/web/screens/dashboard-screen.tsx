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

  const periodBox = dashboard.boxes.find((box) => box.kind === "period");
  const spendableRemaining = periodBox?.cycleRemaining ?? dashboard.boxes[0]?.cycleRemaining ?? 0;

  return (
    <DashboardView
      cycleStartedOn={dashboard.cycleStartedOn}
      settlementTargetDate={dashboard.settlementTargetDate}
      spendableRemaining={spendableRemaining}
      pace={
        dashboard.settlementDue
          ? { kind: "settlement_due", perDay: 0 }
          : { kind: "on_track", daysLeft: 0, perDay: 0 }
      }
      debitBalance={0}
      external={{ label: "その他", total: 0 }}
      categoryLimits={[]}
      dailyCap={null}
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
