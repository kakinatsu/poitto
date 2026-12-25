import { type ClipboardWriter, useStatement } from "../state/statement/use-statement";
import { StatementView } from "../ui/statement-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly currentCycleId: number;
  readonly currentCycleStartedOn: string;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
  /** テストでクリップボードの偽物に差し替える。省略すると本物のクリップボードを使う */
  readonly writeClipboard?: ClipboardWriter;
};

export const StatementScreen = ({
  currentCycleId,
  currentCycleStartedOn,
  onNavigate,
  onNotSetUp,
  writeClipboard,
}: Props) => {
  const statement = useStatement({
    currentCycleId,
    currentCycleStartedOn,
    onNotSetUp,
    ...(writeClipboard === undefined ? {} : { writeClipboard }),
  });

  if (statement.unavailableOverlay !== null) {
    return <UnavailableView message={statement.unavailableOverlay} onRetry={statement.reload} />;
  }

  if (statement.phase === "loading") {
    return <LoadingView message="精算の履歴を読み込んでいます…" />;
  }

  if (statement.phase === "unavailable") {
    return (
      <UnavailableView
        message={statement.loadError ?? "精算の履歴を読み込めませんでした。"}
        onRetry={statement.reload}
      />
    );
  }

  return (
    <StatementView
      options={statement.options}
      selectedCycleId={statement.selectedCycleId}
      markdown={statement.markdown}
      fetching={statement.fetching}
      bannerError={statement.bannerError}
      copyNotice={statement.copyNotice}
      copyError={statement.copyError}
      onBack={() => onNavigate("/records")}
      onSelect={statement.select}
      onCopy={statement.copy}
      onRetry={statement.retryStatement}
      onDismissCopyNotice={statement.dismissCopyNotice}
    />
  );
};
