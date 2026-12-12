import { useCategorySettings } from "../state/categories/use-category-settings";
import { CategorySettingsView } from "../ui/category-settings-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly externalLabel: string;
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

export const CategorySettingsScreen = ({
  externalLabel,
  onAppStateChanged,
  onNavigate,
  onNotSetUp,
}: Props) => {
  const settings = useCategorySettings({ onAppStateChanged, onNotSetUp });

  if (settings.unavailableOverlay !== null) {
    return (
      <UnavailableView
        message={settings.unavailableOverlay}
        onRetry={settings.retryFromUnavailable}
      />
    );
  }

  if (settings.phase === "loading") {
    return <LoadingView message="カテゴリを読み込んでいます…" />;
  }

  if (settings.phase === "unavailable") {
    return (
      <UnavailableView
        message={settings.loadError ?? "カテゴリを読み込めませんでした。"}
        onRetry={settings.reload}
      />
    );
  }

  return (
    <CategorySettingsView
      externalLabel={externalLabel}
      activeItems={settings.activeItems}
      archivedItems={settings.archivedItems}
      dirty={settings.dirty}
      saving={settings.saving}
      bannerError={settings.bannerError}
      bannerReload={settings.bannerReload}
      savedNotice={settings.savedNotice}
      editor={settings.editor}
      discardConfirmOpen={settings.discardConfirmOpen}
      onRequestBack={() => settings.requestExit(() => onNavigate("/settings"))}
      onReload={settings.reload}
      onDismissSavedNotice={settings.dismissSavedNotice}
      onOpenAdd={settings.openAdd}
      onOpenEdit={settings.openEdit}
      onCloseEditor={settings.closeEditor}
      onChangeName={settings.setEditorName}
      onChangePaymentKind={settings.setEditorPaymentKind}
      onChangeCycleLimitText={settings.setEditorCycleLimitText}
      onChangeCountsTowardDailyCap={settings.setEditorCountsTowardDailyCap}
      onApplyEditor={() => {
        settings.applyEditor();
      }}
      onMoveUp={settings.moveUp}
      onMoveDown={settings.moveDown}
      onArchive={settings.archiveItem}
      onRestore={settings.restoreItem}
      onSave={() => void settings.save()}
      onConfirmDiscard={settings.confirmDiscard}
      onCancelDiscard={settings.cancelDiscard}
    />
  );
};
