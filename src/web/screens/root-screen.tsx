// 状態と URL に応じて画面を切り替える（要件 §5.9、ui-design §3.3・§5.2）
import { useEffect } from "react";
import { useAppState } from "../state/session/use-app-state";
import { EmptyState } from "../ui/feedback";
import { AppShell, FocusShell, type NavTab } from "../ui/shell";
import { LoadingView, UnavailableView } from "../ui/status-view";
import { CategorySetupScreen } from "./category-setup-screen";
import { DashboardScreen } from "./dashboard-screen";
import { SetupScreen } from "./setup-screen";

type Props = {
  readonly path: string;
  readonly onNavigate: (to: string, replace?: boolean) => void;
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

type PlaceholderRoute = "/records" | "/settlements" | "/settings";

const placeholderMeta = (
  route: PlaceholderRoute,
): { readonly title: string; readonly tab: NavTab } => {
  switch (route) {
    case "/records":
      return { title: "明細", tab: "records" };
    case "/settlements":
      return { title: "精算", tab: "settlements" };
    case "/settings":
      return { title: "設定", tab: "settings" };
  }
};

export const RootScreen = ({ path, onNavigate }: Props) => {
  const app = useAppState();
  const { state } = app;

  useEffect(() => {
    if (state.kind === "not_set_up" && path !== "/setup") {
      onNavigate("/setup", true);
    } else if (state.kind === "ready" && path === "/setup") {
      onNavigate("/", true);
    }
  }, [state.kind, path, onNavigate]);

  switch (state.kind) {
    case "loading":
      return <LoadingView />;
    case "unavailable":
      return <UnavailableView message={state.message} onRetry={() => void app.refresh()} />;
    case "not_set_up":
      return (
        <SetupScreen
          onDone={async () => {
            await app.refresh();
            onNavigate("/", true);
          }}
        />
      );
    case "ready": {
      const settlementNotice = state.dashboard.pace.kind === "settlement_due";
      if (
        path === "/setup/categories" ||
        path === "/settings/categories" ||
        (path === "/" && state.categorySetup)
      ) {
        return (
          <CategorySetupScreen
            externalLabel={state.dashboard.external.label}
            onDone={async () => {
              await app.categoriesSaved();
              onNavigate("/", true);
            }}
            onSkip={() => {
              app.skipCategorySetup();
              onNavigate("/", true);
            }}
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

      if (path === "/records" || path === "/settlements" || path === "/settings") {
        const meta = placeholderMeta(path);
        return (
          <AppShell
            title={meta.title}
            activeTab={meta.tab}
            settlementNotice={settlementNotice}
            onNavigate={(tab) => onNavigate(pathForTab(tab))}
            onQuickRecord={() => onNavigate("/")}
          >
            <EmptyState
              title="この画面は準備中です"
              description="この機能は今後の段階で追加します。支出の記録と残額の確認はホームから行えます。"
              action={{ label: "ホームへ戻る", onClick: () => onNavigate("/") }}
            />
          </AppShell>
        );
      }

      if (path === "/settlement/wizard") {
        return (
          <FocusShell title="月次精算" backLabel="ホーム" onBack={() => onNavigate("/")}>
            <EmptyState
              title="精算ウィザードは準備中です"
              description="月次精算ウィザードは今後の段階で追加します。"
              action={{ label: "ホームへ戻る", onClick: () => onNavigate("/") }}
            />
          </FocusShell>
        );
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
