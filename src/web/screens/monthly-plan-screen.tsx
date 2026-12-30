import { useMonthlyPlan } from "../state/plan/use-monthly-plan";
import { MonthlyPlanView } from "../ui/monthly-plan-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

export const MonthlyPlanScreen = ({ onAppStateChanged, onNavigate, onNotSetUp }: Props) => {
  const plan = useMonthlyPlan({ onAppStateChanged, onNotSetUp });

  if (plan.unavailableOverlay !== null) {
    return (
      <UnavailableView message={plan.unavailableOverlay} onRetry={plan.retryFromUnavailable} />
    );
  }

  if (plan.phase === "loading") {
    return <LoadingView message="1か月の計画を読み込んでいます…" />;
  }

  if (plan.phase === "unavailable") {
    return (
      <UnavailableView
        message={plan.loadError ?? "1か月の計画を読み込めませんでした。"}
        onRetry={plan.reload}
      />
    );
  }

  return (
    <MonthlyPlanView
      salaryText={plan.salaryText}
      salaryError={plan.salaryError}
      boxItems={plan.boxItems}
      recurringCosts={plan.recurringCosts}
      period={plan.period}
      previousActual={plan.previousActual}
      surplus={plan.surplus}
      previewing={plan.previewing}
      previewError={plan.previewError}
      dirty={plan.dirty}
      saving={plan.saving}
      hasInputError={plan.hasInputError}
      bannerError={plan.bannerError}
      bannerReload={plan.bannerReload}
      savedNotice={plan.savedNotice}
      discardConfirmOpen={plan.discardConfirmOpen}
      onRequestBack={() => plan.requestExit(() => onNavigate("/settings"))}
      onOpenRecurringCosts={() => plan.requestExit(() => onNavigate("/settings/recurring-costs"))}
      onOpenBudgetBoxes={() => plan.requestExit(() => onNavigate("/settings/budget-boxes"))}
      onReload={plan.reload}
      onRetryPreview={plan.retryPreview}
      onDismissSavedNotice={plan.dismissSavedNotice}
      onChangeSalary={plan.setSalary}
      onChangeBoxAmount={plan.setBoxAmount}
      onSave={() => void plan.save()}
      onConfirmDiscard={plan.confirmDiscard}
      onCancelDiscard={plan.cancelDiscard}
    />
  );
};
