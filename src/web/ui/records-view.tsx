import { formatDate } from "../format/date";
import { formatSignedYen, formatYen } from "../format/yen";
import { Badge } from "./feedback";

type Row = {
  kind: "expense" | "top-up";
  id: number;
  amount: number;
  memo: string | null;
  label: string;
  payment: string | null;
  shortcut: boolean;
  onClick: () => void;
};
export const RecordDay = ({ date, rows }: { date: string; rows: readonly Row[] }) => (
  <section className="flex min-w-0 flex-col gap-2">
    <h2 className="font-bold text-sm text-text">{formatDate(date)}</h2>
    {rows.map((row) => (
      <button
        type="button"
        key={`${row.kind}-${row.id}`}
        onClick={row.onClick}
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-control border border-border-strong bg-surface p-3 text-left"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-2 break-all text-sm text-text">
          <span className="flex flex-wrap gap-2">
            {row.kind === "top-up" ? <Badge>途中補充</Badge> : null}
            {row.label}
            {row.payment === null ? null : <Badge>{row.payment}</Badge>}
            {row.shortcut ? <Badge>SC</Badge> : null}
          </span>
          {row.memo === null ? null : <span className="text-muted text-xs">{row.memo}</span>}
        </span>
        <span
          className={
            row.kind === "top-up"
              ? "shrink-0 font-bold text-primary text-sm tabular-nums"
              : "shrink-0 font-bold text-sm text-text tabular-nums"
          }
        >
          {row.kind === "top-up" ? formatSignedYen(row.amount) : formatYen(row.amount)}
        </span>
      </button>
    ))}
  </section>
);
