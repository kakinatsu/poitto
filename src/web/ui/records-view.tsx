import { formatDate } from "../format/date";
import { formatPoints, formatYen } from "../format/yen";
import { Badge } from "./feedback";

type Row = {
  readonly id: number;
  readonly amount: number;
  readonly pointsUsed: number;
  readonly memo: string | null;
  readonly label: string;
  readonly shortcut: boolean;
  readonly fromSavings: boolean;
  readonly onClick: () => void;
};

export const RecordDay = ({
  date,
  rows,
}: {
  readonly date: string;
  readonly rows: readonly Row[];
}) => (
  <section className="flex min-w-0 flex-col gap-2">
    <h2 className="font-bold text-sm text-text">{formatDate(date)}</h2>
    {rows.map((row) => (
      <button
        type="button"
        key={row.id}
        onClick={row.onClick}
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-control border border-border-strong bg-surface p-3 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1 break-words text-sm text-text">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="min-w-0 break-words font-medium">{row.label}</span>
            {row.shortcut ? <Badge>SC</Badge> : null}
            {row.fromSavings ? <Badge tone="primary">貯金から</Badge> : null}
          </span>
          {row.memo === null ? null : (
            <span className="break-words text-muted text-xs">{row.memo}</span>
          )}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="font-bold text-sm text-text tabular-nums">{formatYen(row.amount)}</span>
          {row.pointsUsed > 0 ? (
            <span className="rounded-pill bg-primary-soft px-2 py-0.5 font-medium text-primary text-xs tabular-nums">
              {`ポイント ${formatPoints(row.pointsUsed)}`}
            </span>
          ) : null}
        </span>
      </button>
    ))}
  </section>
);
