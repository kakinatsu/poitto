import { useCardSettings } from "../state/cards/use-card-settings";
import { CardSettingsView } from "../ui/card-settings-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

export const CardSettingsScreen = ({ onNavigate, onNotSetUp }: Props) => {
  const cards = useCardSettings({ onNotSetUp });

  if (cards.unavailableOverlay !== null) {
    return (
      <UnavailableView message={cards.unavailableOverlay} onRetry={cards.retryFromUnavailable} />
    );
  }

  if (cards.phase === "loading") {
    return <LoadingView message="カードを読み込んでいます…" />;
  }

  if (cards.phase === "unavailable") {
    return (
      <UnavailableView
        message={cards.loadError ?? "カードを読み込めませんでした。"}
        onRetry={cards.reload}
      />
    );
  }

  return (
    <CardSettingsView
      activeItems={cards.activeItems}
      archivedItems={cards.archivedItems}
      activeLimit={cards.activeLimit}
      dirty={cards.dirty}
      saving={cards.saving}
      bannerError={cards.bannerError}
      bannerReload={cards.bannerReload}
      savedNotice={cards.savedNotice}
      editor={cards.editor}
      discardConfirmOpen={cards.discardConfirmOpen}
      onRequestBack={() => cards.requestExit(() => onNavigate("/settings"))}
      onReload={cards.reload}
      onDismissSavedNotice={cards.dismissSavedNotice}
      onOpenAdd={cards.openAdd}
      onOpenEdit={cards.openEdit}
      onCloseEditor={cards.closeEditor}
      onChangeName={cards.setEditorName}
      onApplyEditor={() => {
        cards.applyEditor();
      }}
      onMoveUp={cards.moveUp}
      onMoveDown={cards.moveDown}
      onArchive={cards.archiveItem}
      onRestore={cards.restoreItem}
      onSave={() => void cards.save()}
      onConfirmDiscard={cards.confirmDiscard}
      onCancelDiscard={cards.cancelDiscard}
    />
  );
};
