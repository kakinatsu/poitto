// 定期支出マスタの出力画面（/settings/recurring-costs/export）の表示部品。明細の出力（statement-view）にそろえる
import { useId } from "react";
import { Toast } from "./feedback";
import { ErrorText, Note } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

type Props = {
  readonly markdown: string;
  readonly notice: string | null;
  readonly outputError: string | null;
  readonly onBack: () => void;
  readonly onCopy: () => void;
  readonly onSave: () => void;
  readonly onDismissNotice: () => void;
};

export const RecurringCostExportView = (props: Props) => {
  const previewId = useId();
  return (
    <FocusShell
      title="定期支出の出力"
      backLabel="定期支出"
      onBack={props.onBack}
      footer={
        <StickyActionBar
          secondaryLabel="ファイルに保存"
          onSecondary={props.onSave}
          primaryLabel="テキストをコピー"
          onPrimary={props.onCopy}
        />
      }
    >
      <Note>
        AI との相談にそのまま使えるよう、用語の説明を付けています。項目名と金額がそのまま入ります。
      </Note>
      <ErrorText message={props.outputError} />
      <section aria-labelledby={previewId} className="flex min-w-0 flex-col gap-2">
        <h2 id={previewId} className="font-bold text-sm text-text">
          出力の内容（Markdown）
        </h2>
        <pre className="min-w-0 select-text whitespace-pre-wrap break-words rounded-card border border-border bg-surface p-4 font-mono text-text text-xs tabular-nums">
          {props.markdown}
        </pre>
      </section>
      <Toast message={props.notice} onDismiss={props.onDismissNotice} />
    </FocusShell>
  );
};
