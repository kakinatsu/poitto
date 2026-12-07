// 状態に応じて、出す画面を選ぶ（要件 §5.9：セットアップが済むまでほかの画面は使えない）
import { useAppState } from "../state/session/use-app-state";
import { LoadingView, UnavailableView } from "../ui/status-view";
import { CategorySetupScreen } from "./category-setup-screen";
import { DashboardScreen } from "./dashboard-screen";
import { SetupScreen } from "./setup-screen";

export const RootScreen = () => {
  const { state, refresh } = useAppState();
  switch (state.kind) {
    case "loading":
      return <LoadingView />;
    case "unavailable":
      return <UnavailableView message={state.message} onRetry={() => void refresh()} />;
    case "not_set_up":
      return <SetupScreen onDone={refresh} />;
    case "needs_categories":
      return <CategorySetupScreen externalLabel={state.externalLabel} onDone={refresh} />;
    case "ready":
      return (
        <DashboardScreen
          dashboard={state.dashboard}
          categories={state.categories}
          onRecorded={refresh}
        />
      );
  }
};
