import { useBudgetBoxes } from "../state/budget-boxes/use-budget-boxes";
import { BudgetBoxesView } from "../ui/budget-boxes-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

export const BudgetBoxesScreen = ({ onAppStateChanged, onNavigate, onNotSetUp }: Props) => {
  const boxes = useBudgetBoxes({ onAppStateChanged, onNotSetUp });

  if (boxes.unavailableOverlay !== null) {
    return (
      <UnavailableView message={boxes.unavailableOverlay} onRetry={boxes.retryFromUnavailable} />
    );
  }

  if (boxes.phase === "loading") {
    return <LoadingView message="予算の枠を読み込んでいます…" />;
  }

  if (boxes.phase === "unavailable") {
    return (
      <UnavailableView
        message={boxes.loadError ?? "予算の枠を読み込めませんでした。"}
        onRetry={boxes.reload}
      />
    );
  }

  return (
    <BudgetBoxesView
      items={boxes.items}
      dirty={boxes.dirty}
      saving={boxes.saving}
      bannerError={boxes.bannerError}
      bannerReload={boxes.bannerReload}
      savedNotice={boxes.savedNotice}
      discardConfirmOpen={boxes.discardConfirmOpen}
      onRequestBack={() => boxes.requestExit(() => onNavigate("/settings"))}
      onReload={boxes.reload}
      onDismissSavedNotice={boxes.dismissSavedNotice}
      onChangeName={boxes.setBoxName}
      onChangeAmountText={boxes.setBoxAmountText}
      onSave={() => void boxes.save()}
      onConfirmDiscard={boxes.confirmDiscard}
      onCancelDiscard={boxes.cancelDiscard}
    />
  );
};
