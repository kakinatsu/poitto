// 状態と URL に応じて画面を切り替える（要件 §5.4・§5.9、ui-design §3.3・§5.2・§6.1・§6.8）
import { useEffect, useState } from "react";
import { useAppState } from "../state/session/use-app-state";
import { EmptyState } from "../ui/feedback";
import { FocusShell, type NavTab } from "../ui/shell";
import { LoadingView, UnavailableView } from "../ui/status-view";
import { BudgetBoxesScreen } from "./budget-boxes-screen";
import { CardSettingsScreen } from "./card-settings-screen";
import { CategorySettingsScreen } from "./category-settings-screen";
import { CategorySetupScreen } from "./category-setup-screen";
import { DashboardScreen } from "./dashboard-screen";
import { GeneralSettingsScreen } from "./general-settings-screen";
import { MonthlyPlanScreen } from "./monthly-plan-screen";
import { NotificationSettingsScreen } from "./notification-settings-screen";
import { QuickRecordScreen } from "./quick-record-screen";
import { RecordsScreen } from "./records-screen";
import { RecurringCostExportScreen } from "./recurring-cost-export-screen";
import { RecurringCostsScreen } from "./recurring-costs-screen";
import { SettingsHubScreen } from "./settings-hub-screen";
import { SettlementDetailScreen } from "./settlement-detail-screen";
import { SettlementHubScreen } from "./settlement-hub-screen";
import { SettlementWizardScreen } from "./settlement-wizard-screen";
import { SetupScreen } from "./setup-screen";
import { StatementScreen } from "./statement-screen";

type Props = {
  readonly path: string;
  readonly onNavigate: (to: string, replace?: boolean) => void;
};

const SETTLEMENT_DETAIL_PATH = /^\/settlements\/([1-9]\d*)$/u;

const parseSettlementDetailId = (path: string): number | null => {
  const match = SETTLEMENT_DETAIL_PATH.exec(path);
  if (match === null) {
    return null;
  }
  const id = Number(match[1]);
  return Number.isSafeInteger(id) ? id : null;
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

export const RootScreen = ({ path, onNavigate }: Props) => {
  const [quick, setQuick] = useState(false);
  const app = useAppState();
  const { state } = app;
  const [pendingPathAfterSetup, setPendingPathAfterSetup] = useState<string | null>(null);

  useEffect(() => {
    if (state.kind === "not_set_up" && path !== "/setup") {
      onNavigate("/setup", true);
      return;
    }
    if (state.kind !== "ready") {
      return;
    }
    if (pendingPathAfterSetup !== null) {
      if (path !== pendingPathAfterSetup) {
        onNavigate(pendingPathAfterSetup, true);
      } else {
        setPendingPathAfterSetup(null);
      }
      return;
    }
    if (path === "/setup") {
      onNavigate("/", true);
    }
  }, [state.kind, path, pendingPathAfterSetup, onNavigate]);

  const handleNotSetUp = async () => {
    await app.refresh();
    onNavigate("/setup", true);
  };

  switch (state.kind) {
    case "loading":
      return <LoadingView />;
    case "unavailable":
      return <UnavailableView message={state.message} onRetry={() => void app.refresh()} />;
    case "not_set_up":
      return (
        <SetupScreen
          onDone={async () => {
            setPendingPathAfterSetup("/setup/categories");
            await app.refresh();
          }}
          onAlreadySetUp={async () => {
            await app.refresh();
            onNavigate("/", true);
          }}
        />
      );
    case "ready": {
      const settlementNotice = state.dashboard.settlementDue;

      if (path === "/setup" && pendingPathAfterSetup !== null) {
        return <LoadingView />;
      }

      if (path === "/setup/categories") {
        return (
          <CategorySetupScreen
            budgetBoxes={state.dashboard.boxes.map((box) => ({
              id: box.budgetBoxId,
              kind: box.kind,
              name: box.name,
            }))}
            existingCategoryCount={state.categories.length}
            onDone={async () => {
              await app.refresh();
              onNavigate("/setup/recurring-costs", true);
            }}
            onSkip={() => onNavigate("/setup/recurring-costs", true)}
            onOpenCategorySettings={() => onNavigate("/settings/categories")}
            onNotSetUp={handleNotSetUp}
            onReload={() => void app.refresh()}
          />
        );
      }

      if (path === "/setup/recurring-costs") {
        return (
          <RecurringCostsScreen
            mode="onboarding"
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/" || path === "/setup") {
        return (
          <DashboardScreen
            dashboard={state.dashboard}
            categories={state.categories}
            onRecorded={app.refresh}
            onNavigate={(to) => onNavigate(to)}
          />
        );
      }

      if (path === "/records")
        return (
          <RecordsScreen
            dashboard={state.dashboard}
            onNavigate={onNavigate}
            onTab={(tab) => onNavigate(pathForTab(tab))}
            refreshApp={app.refresh}
          />
        );
      const quickSheet = (
        <QuickRecordScreen
          open={quick}
          onClose={() => setQuick(false)}
          categories={state.categories}
          dashboard={state.dashboard}
          onRecorded={app.refresh}
          onNavigate={onNavigate}
        />
      );
      if (path === "/settlements") {
        return (
          <>
            <SettlementHubScreen
              settlementTargetDate={state.dashboard.settlementTargetDate}
              settlementDue={settlementNotice}
              onQuickRecord={() => setQuick(true)}
              onAppStateChanged={app.refresh}
              onNavigate={onNavigate}
              onNotSetUp={handleNotSetUp}
            />
            {quickSheet}
          </>
        );
      }

      const settlementDetailId = parseSettlementDetailId(path);
      if (settlementDetailId !== null) {
        return (
          <SettlementDetailScreen
            settlementId={settlementDetailId}
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settings") {
        return (
          <>
            <SettingsHubScreen
              onQuickRecord={() => setQuick(true)}
              settlementNotice={settlementNotice}
              onNavigate={(to) => onNavigate(to)}
              onNotSetUp={handleNotSetUp}
            />
            {quickSheet}
          </>
        );
      }

      if (path === "/settings/plan") {
        return (
          <MonthlyPlanScreen
            onAppStateChanged={app.refresh}
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settings/budget-boxes") {
        return (
          <BudgetBoxesScreen
            onAppStateChanged={app.refresh}
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settings/recurring-costs") {
        return (
          <RecurringCostsScreen
            mode="settings"
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settings/recurring-costs/export") {
        return <RecurringCostExportScreen onNavigate={onNavigate} onNotSetUp={handleNotSetUp} />;
      }

      if (path === "/settings/categories") {
        return (
          <CategorySettingsScreen
            onAppStateChanged={app.refresh}
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settings/cards") {
        return <CardSettingsScreen onNavigate={onNavigate} onNotSetUp={handleNotSetUp} />;
      }

      if (path === "/settings/general") {
        return (
          <GeneralSettingsScreen
            onAppStateChanged={app.refresh}
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settings/notifications") {
        return <NotificationSettingsScreen onNavigate={onNavigate} onNotSetUp={handleNotSetUp} />;
      }

      if (path === "/statement") {
        return (
          <StatementScreen
            currentCycleId={state.dashboard.cycleId}
            currentCycleStartedOn={state.dashboard.cycleStartedOn}
            onNavigate={onNavigate}
            onNotSetUp={handleNotSetUp}
          />
        );
      }

      if (path === "/settlement/wizard") {
        return <SettlementWizardScreen onAppStateChanged={app.refresh} onNavigate={onNavigate} />;
      }

      return (
        <FocusShell
          title="ページが見つかりません"
          backLabel="ホーム"
          onBack={() => onNavigate("/")}
        >
          <EmptyState
            title="ページが見つかりません"
            description="指定された URL の画面はありません。"
            action={{ label: "ホームへ戻る", onClick: () => onNavigate("/") }}
          />
        </FocusShell>
      );
    }
  }
};
