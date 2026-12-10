// 状態に応じて、出す画面を選ぶ（要件 §5.9：セットアップが済むまでほかの画面は使えない）
import { useAppState } from "../state/session/use-app-state";
import { LoadingView, NotFoundView, UnavailableView } from "../ui/status-view";
import { CategorySetupScreen } from "./category-setup-screen";
import { DashboardScreen } from "./dashboard-screen";
import { SetupScreen } from "./setup-screen";

export const RootScreen = ({
  categoryRoute,
  onCategoryRoute,
  onHome,
}: {
  readonly categoryRoute: boolean;
  readonly onCategoryRoute: () => void;
  readonly onHome: () => void;
}) => {
  const app = useAppState();
  const { state } = app;
  switch (state.kind) {
    case "loading":
      return <LoadingView />;
    case "unavailable":
      return <UnavailableView message={state.message} onRetry={() => void app.refresh()} />;
    case "not_set_up":
      return <SetupScreen onDone={app.refresh} />;
    case "ready":
      return categoryRoute || state.categorySetup ? (
        <CategorySetupScreen
          externalLabel={state.dashboard.external.label}
          onDone={async () => {
            await app.categoriesSaved();
            onHome();
          }}
          onSkip={() => {
            app.skipCategorySetup();
            onHome();
          }}
        />
      ) : (
        <DashboardScreen
          dashboard={state.dashboard}
          categories={state.categories}
          onRecorded={app.refresh}
          onOpenCategorySetup={onCategoryRoute}
        />
      );
  }
};

export const NotFoundScreen = () => <NotFoundView />;
