import { useRecurringCostExport } from "../state/recurring-costs/use-recurring-cost-export";
import type { TextFileSaver } from "../state/save-text-file";
import { RecurringCostExportView } from "../ui/recurring-cost-export-view";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
  /** テストで偽物に差し替える。省略すると本物のクリップボードとファイルの保存を使う */
  readonly writeClipboard?: (text: string) => Promise<void>;
  readonly saveFile?: TextFileSaver;
};

export const RecurringCostExportScreen = ({
  onNavigate,
  onNotSetUp,
  writeClipboard,
  saveFile,
}: Props) => {
  const output = useRecurringCostExport({
    onNotSetUp,
    ...(writeClipboard === undefined ? {} : { writeClipboard }),
    ...(saveFile === undefined ? {} : { saveFile }),
  });
  const { load } = output;

  switch (load.kind) {
    case "loading":
      return <LoadingView message="定期支出を読み込んでいます…" />;
    case "unavailable":
      return <UnavailableView message={load.message} onRetry={output.reload} />;
    case "ready":
      return (
        <RecurringCostExportView
          markdown={load.markdown}
          notice={output.notice}
          outputError={output.outputError}
          onBack={() => onNavigate("/settings/recurring-costs")}
          onCopy={() => output.copy(load.markdown)}
          onSave={() => output.save(load.markdown)}
          onDismissNotice={output.dismissNotice}
        />
      );
  }
};
