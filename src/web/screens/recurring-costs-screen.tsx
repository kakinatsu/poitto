import { useRecurringCosts } from "../state/recurring-costs/use-recurring-costs";
import { RecurringCostEditorView } from "../ui/recurring-cost-editor-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly mode: "settings" | "onboarding";
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

export const RecurringCostsScreen = ({ mode, onNavigate, onNotSetUp }: Props) => {
  const costs = useRecurringCosts({ onNotSetUp });

  if (costs.unavailableOverlay !== null) {
    return (
      <UnavailableView message={costs.unavailableOverlay} onRetry={costs.retryFromUnavailable} />
    );
  }

  if (costs.phase === "loading") {
    return <LoadingView message="定期支出を読み込んでいます…" />;
  }

  if (costs.phase === "unavailable") {
    return (
      <UnavailableView
        message={costs.loadError ?? "定期支出を読み込めませんでした。"}
        onRetry={costs.reload}
      />
    );
  }

  const handleSave = () => {
    void (async () => {
      if (mode === "onboarding") {
        if (!costs.dirty && costs.activeItems.length > 0) {
          onNavigate("/", true);
          return;
        }
        const ok = await costs.save();
        if (ok) {
          onNavigate("/", true);
        }
        return;
      }
      await costs.save();
    })();
  };

  return (
    <RecurringCostEditorView
      mode={mode}
      activeItems={costs.activeItems}
      archivedItems={costs.archivedItems}
      dirty={costs.dirty}
      saving={costs.saving}
      bannerError={costs.bannerError}
      bannerReload={costs.bannerReload}
      savedNotice={costs.savedNotice}
      editor={costs.editor}
      todayYear={costs.todayYear}
      discardConfirmOpen={costs.discardConfirmOpen}
      onRequestBack={() => costs.requestExit(() => onNavigate("/settings/plan"))}
      onOpenExport={() => onNavigate("/settings/recurring-costs/export")}
      onSkipOnboarding={() => costs.requestExit(() => onNavigate("/", true))}
      onReload={costs.reload}
      onDismissSavedNotice={costs.dismissSavedNotice}
      onOpenAdd={costs.openAdd}
      onOpenEdit={costs.openEdit}
      onCloseEditor={costs.closeEditor}
      onChangeName={costs.setEditorName}
      onChangeCostGroup={costs.setEditorCostGroup}
      onChangeChargeDayText={costs.setEditorChargeDayText}
      onChangeKind={costs.setEditorKind}
      onChangeAmountText={costs.setEditorAmountText}
      onChangeChargeAmountText={costs.setEditorChargeAmountText}
      onChangeIntervalPreset={costs.setEditorIntervalPreset}
      onChangeCustomIntervalText={costs.setEditorCustomIntervalText}
      onChangeRenewalYear={costs.setEditorRenewalYear}
      onChangeRenewalMonth={costs.setEditorRenewalMonth}
      onChangeReferenceAmountText={costs.setEditorReferenceAmountText}
      onApplyEditor={() => {
        costs.applyEditor();
      }}
      onMoveUp={costs.moveUp}
      onMoveDown={costs.moveDown}
      onArchive={costs.archiveItem}
      onRestore={costs.restoreItem}
      onSave={handleSave}
      onConfirmDiscard={costs.confirmDiscard}
      onCancelDiscard={costs.cancelDiscard}
    />
  );
};
