// 明細出力画面（/statement）の表示部品（要件 §5.7、ui-design §5.2・§6.5）
import { useId } from "react";
import { formatDate, formatSettlementTitle } from "../format/date";
import { Banner, Toast } from "./feedback";
import { Card, ErrorText, Note } from "./parts";
import { FocusShell, StickyActionBar } from "./shell";

/** 明細を出せるサイクル */
export type StatementCycleView =
  | { readonly kind: "current"; readonly cycleId: number; readonly startedOn: string }
  | {
      readonly kind: "settled";
      readonly cycleId: number;
      readonly payMonth: { readonly year: number; readonly month: number } | null;
      readonly completedAt: string;
    };

type Props = {
  readonly options: readonly StatementCycleView[];
  readonly selectedCycleId: number;
  readonly markdown: string | null;
  readonly fetching: boolean;
  readonly bannerError: string | null;
  readonly copyNotice: string | null;
  readonly copyError: string | null;
  readonly onBack: () => void;
  readonly onSelect: (cycleId: number) => void;
  readonly onCopy: () => void;
  readonly onRetry: () => void;
  readonly onDismissCopyNotice: () => void;
};

const cycleLabel = (option: StatementCycleView): string =>
  option.kind === "current"
    ? `今のサイクル（${formatDate(option.startedOn)}〜）`
    : formatSettlementTitle(option.payMonth, option.completedAt);

export const StatementView = (props: Props) => {
  const selectId = useId();
  const previewId = useId();
  return (
    <FocusShell
      title="明細の出力"
      backLabel="明細"
      onBack={props.onBack}
      footer={
        <StickyActionBar
          primaryLabel="テキストをコピー"
          onPrimary={props.onCopy}
          primaryDisabled={props.markdown === null || props.fetching}
        />
      }
    >
      <Card>
        <label htmlFor={selectId} className="font-medium text-sm text-text">
          出力するサイクル
        </label>
        <select
          id={selectId}
          value={props.selectedCycleId}
          onChange={(event) => props.onSelect(Number(event.target.value))}
          disabled={props.fetching}
          className="min-h-11 w-full min-w-0 rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-text disabled:opacity-50"
        >
          {props.options.map((option) => (
            <option key={option.cycleId} value={option.cycleId}>
              {cycleLabel(option)}
            </option>
          ))}
        </select>
        <Note>精算したサイクルは、末尾に記録漏れ（調整分）が付きます。</Note>
      </Card>
      {props.bannerError === null ? null : (
        <Banner
          tone="danger"
          message={props.bannerError}
          action={{ label: "もう一度読み込む", onClick: props.onRetry }}
        />
      )}
      <ErrorText message={props.copyError} />
      {props.fetching ? (
        <p role="status" className="text-muted text-sm">
          明細を作っています…
        </p>
      ) : null}
      {props.markdown === null ? null : (
        <section aria-labelledby={previewId} className="flex min-w-0 flex-col gap-2">
          <h2 id={previewId} className="font-bold text-sm text-text">
            出力の内容（Markdown）
          </h2>
          <pre className="min-w-0 select-text whitespace-pre-wrap break-words rounded-card border border-border bg-surface p-4 font-mono text-text text-xs tabular-nums">
            {props.markdown}
          </pre>
        </section>
      )}
      <Toast message={props.copyNotice} onDismiss={props.onDismissCopyNotice} />
    </FocusShell>
  );
};
