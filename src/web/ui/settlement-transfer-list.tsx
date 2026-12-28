// Step 4 の振替予定リストと Step 5 の振替チェックリスト（要件 §5.3-4・§5.3-5、ui-design §6.6）
import { formatYen } from "../format/yen";
import { Badge } from "./feedback";

export type PlannedTransferItem =
  | { readonly kind: "debit_refill"; readonly amount: number }
  | { readonly kind: "debit_return"; readonly amount: number }
  | { readonly kind: "extra_repayment"; readonly label: string; readonly amount: number }
  | { readonly kind: "savings"; readonly amount: number }
  | { readonly kind: "savings_withdrawal"; readonly amount: number };

export type ChecklistTransferItem = PlannedTransferItem & {
  readonly id: number;
  readonly checkedAt: string | null;
};

type TransferLabelMeta = {
  readonly direction: string;
  readonly badge: string;
  readonly tone: "primary" | "warning" | "success" | "danger";
};

const transferMeta = (transfer: PlannedTransferItem, isDeficit: boolean): TransferLabelMeta => {
  switch (transfer.kind) {
    case "debit_refill":
      return {
        direction: "メイン口座 → デビット口座",
        badge: "補充",
        tone: "primary",
      };
    case "debit_return":
      return {
        direction: "デビット口座 → メイン口座",
        badge: "余剰回収",
        tone: "warning",
      };
    case "extra_repayment":
      return {
        direction: `メイン口座 → ${transfer.label}`,
        badge: "追加返済",
        tone: "primary",
      };
    case "savings":
      return {
        direction: "メイン口座 → 貯金口座",
        badge: "貯金",
        tone: "success",
      };
    case "savings_withdrawal":
      return {
        direction: "貯金口座 → メイン口座",
        badge: isDeficit ? "赤字補填" : "貯金から",
        tone: isDeficit ? "danger" : "primary",
      };
  }
};

type PreviewProps = {
  readonly mode: "preview";
  readonly transfers: readonly PlannedTransferItem[];
  readonly isDeficit: boolean;
};

type ChecklistProps = {
  readonly mode: "checklist";
  readonly transfers: readonly ChecklistTransferItem[];
  readonly isDeficit: boolean;
  readonly checkingTransferId: number | null;
  readonly onToggle: (transferId: number, checked: boolean) => void;
};

export const SettlementTransferList = (props: PreviewProps | ChecklistProps) => {
  if (props.transfers.length === 0) {
    return (
      <p className="rounded-control bg-surface-subtle p-3 text-muted text-sm">
        振替が必要な項目はありません（すべて 0 円です）。
      </p>
    );
  }

  if (props.mode === "preview") {
    return (
      <ul className="flex flex-col gap-2">
        {props.transfers.map((transfer) => {
          const meta = transferMeta(transfer, props.isDeficit);
          return (
            <li
              key={`${transfer.kind}-${meta.direction}`}
              className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-control bg-surface-subtle p-3"
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <Badge tone={meta.tone}>{meta.badge}</Badge>
                <span className="min-w-0 break-words font-medium text-sm text-text">
                  {meta.direction}
                </span>
              </div>
              <span className="shrink-0 font-bold text-base text-text tabular-nums">
                {formatYen(transfer.amount)}
              </span>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {props.transfers.map((transfer) => {
        const meta = transferMeta(transfer, props.isDeficit);
        const checked = transfer.checkedAt !== null;
        const busy = props.checkingTransferId === transfer.id;
        return (
          <li key={transfer.id}>
            <label
              className={`flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-control border p-3 ${
                checked ? "border-border bg-success-soft" : "border-border-strong bg-surface"
              } ${busy ? "opacity-50" : ""}`}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={busy}
                onChange={() => props.onToggle(transfer.id, !checked)}
                className="size-5 shrink-0"
              />
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  <Badge tone={meta.tone}>{meta.badge}</Badge>
                  <span className="min-w-0 break-words font-medium text-sm text-text">
                    {meta.direction}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge tone={checked ? "success" : "neutral"}>{checked ? "済" : "未実行"}</Badge>
                  <span className="font-bold text-base text-text tabular-nums">
                    {formatYen(transfer.amount)}
                  </span>
                </div>
              </div>
            </label>
          </li>
        );
      })}
    </ul>
  );
};
