// 精算詳細画面（/settlements/:id、要件 §5.6、ui-design §6.7）。個別 ID 画面には取り消しボタンを置かない
import { formatInstantDate } from "../format/date";
import { formatSignedYen, formatYen } from "../format/yen";
import { Badge, Banner } from "./feedback";
import { Card } from "./parts";
import type { CostGroupLabelKey } from "./settlement-steps-view";
import type { SweepAllocationView } from "./settlement-summary-view";
import { type ChecklistTransferItem, SettlementTransferList } from "./settlement-transfer-list";
import { FocusShell } from "./shell";

export type ConfirmedCostLineSourceView =
  | {
      readonly kind: "recurring_cost";
      readonly recurringCostId: number;
      readonly ruleKind: "fixed" | "annual_reserve" | "variable" | "occasional";
      readonly costGroup: CostGroupLabelKey;
    }
  | { readonly kind: "adhoc" }
  | { readonly kind: "pre_start" };

export type ConfirmedCostLineView = {
  readonly source: ConfirmedCostLineSourceView;
  readonly name: string;
  readonly amount: number;
};

export type SettlementDetailViewData = {
  readonly id: number;
  readonly cycleId: number;
  readonly completedAt: string;
  readonly input: {
    readonly salary: number;
    readonly extraIncome: number;
    readonly extraIncomeMemo: string | null;
    readonly costLines: readonly ConfirmedCostLineView[];
    readonly debitActualBalance: number;
    readonly externalRecordedTotal: number;
    readonly externalActual: number;
    readonly nextVariableBudget: number;
  };
  readonly result: {
    readonly debitSpent: number;
    readonly unrecordedAmount: number;
    readonly mainSurplus: number;
    readonly variableSurplus: number;
    readonly totalSweep: number;
    readonly debitRefill: number;
    readonly allocation: SweepAllocationView;
  };
  readonly transfers: readonly ChecklistTransferItem[];
};

type Props = {
  readonly settlement: SettlementDetailViewData;
  readonly externalLabel: string;
  readonly checkingTransferId: number | null;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly onToggleTransfer: (transferId: number, checked: boolean) => void;
  readonly onBack: () => void;
  readonly onReload: () => void;
};

const sweepTone = (
  totalSweep: number,
  allocationKind: SweepAllocationView["kind"],
): {
  readonly label: string;
  readonly badgeTone: "danger" | "success" | "neutral";
  readonly textClass: string;
} => {
  if (allocationKind === "deficit" || totalSweep < 0) {
    return { label: "赤字補填", badgeTone: "danger", textClass: "text-danger" };
  }
  if (totalSweep > 0) {
    return { label: "余剰配分", badgeTone: "success", textClass: "text-success" };
  }
  return { label: "収支ゼロ", badgeTone: "neutral", textClass: "text-text" };
};

const ruleKindLabel = (
  ruleKind: "fixed" | "annual_reserve" | "variable" | "occasional",
): string => {
  switch (ruleKind) {
    case "fixed":
      return "毎月定額";
    case "annual_reserve":
      return "年払い積立";
    case "variable":
      return "毎月変動";
    case "occasional":
      return "不定期";
  }
};

const costGroupLabel = (costGroup: CostGroupLabelKey): string => {
  switch (costGroup) {
    case "living":
      return "生活費";
    case "subscription":
      return "サブスク";
    case "debt_minimum":
      return "最低返済";
    case "other":
      return "その他";
  }
};

const costLineBadges = (source: ConfirmedCostLineSourceView): readonly string[] => {
  switch (source.kind) {
    case "recurring_cost":
      return [ruleKindLabel(source.ruleKind), costGroupLabel(source.costGroup)];
    case "adhoc":
      return ["臨時固定費"];
    case "pre_start":
      return ["使い始める前の利用分"];
  }
};

const keyCostLines = (
  lines: readonly ConfirmedCostLineView[],
): readonly { readonly key: string; readonly line: ConfirmedCostLineView }[] => {
  const counts = new Map<string, number>();
  return lines.map((line) => {
    const base =
      line.source.kind === "recurring_cost"
        ? `rc-${line.source.recurringCostId}`
        : line.source.kind === "pre_start"
          ? "pre_start"
          : `adhoc-${line.name}-${line.amount}`;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return { key: seen === 0 ? base : `${base}-${seen}`, line };
  });
};

export const SettlementDetailView = (props: Props) => {
  const { settlement } = props;
  const tone = sweepTone(settlement.result.totalSweep, settlement.result.allocation.kind);
  const doneCount = settlement.transfers.filter((item) => item.checkedAt !== null).length;
  const totalCount = settlement.transfers.length;
  const extraRepayTransfer = settlement.transfers.find((item) => item.kind === "extra_repayment");
  const externalEdited = settlement.input.externalActual !== settlement.input.externalRecordedTotal;

  return (
    <FocusShell
      title={`${formatInstantDate(settlement.completedAt)} 確定の精算`}
      backLabel="精算"
      onBack={props.onBack}
    >
      {props.bannerError === null ? null : (
        <Banner
          tone="danger"
          message={props.bannerError}
          {...(props.bannerReload
            ? { action: { label: "再読み込み", onClick: props.onReload } }
            : {})}
        />
      )}

      {/* 1. 総スイープ額・配分サマリ */}
      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="text-muted text-xs tabular-nums">
            {`${formatInstantDate(settlement.completedAt)} 確定`}
          </span>
          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
        </div>
        <p className={`font-bold text-hero tabular-nums wrap-anywhere ${tone.textClass}`}>
          {formatSignedYen(settlement.result.totalSweep)}
        </p>

        {settlement.result.allocation.kind === "deficit" ? (
          <p className="rounded-control bg-danger-soft p-3 text-danger text-xs tabular-nums">
            {`来月枠は削らず貯金口座から補填しました（補填額 ${formatYen(settlement.result.allocation.shortfall)}）。`}
          </p>
        ) : (
          <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
            {extraRepayTransfer !== undefined || settlement.result.allocation.extraRepayment > 0 ? (
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <dt className="min-w-0 flex-1 break-words text-muted">
                  {extraRepayTransfer !== undefined && extraRepayTransfer.kind === "extra_repayment"
                    ? `追加返済（${extraRepayTransfer.label}）`
                    : "追加返済"}
                </dt>
                <dd className="shrink-0 font-bold text-text tabular-nums">
                  {formatYen(settlement.result.allocation.extraRepayment)}
                </dd>
              </div>
            ) : null}
            <div className="flex min-w-0 items-baseline justify-between gap-2">
              <dt className="text-muted">貯金</dt>
              <dd className="font-bold text-text tabular-nums">
                {formatYen(settlement.result.allocation.savings)}
              </dd>
            </div>
          </dl>
        )}
      </Card>

      {/* 2. 銀行振替チェックリスト */}
      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm text-text">銀行振替チェックリスト</h2>
          {totalCount > 0 ? (
            <Badge tone={doneCount === totalCount ? "success" : "neutral"}>
              {`${doneCount} / ${totalCount} 件完了`}
            </Badge>
          ) : null}
        </div>
        <p className="text-muted text-xs">
          チェック状態は自動で保存されるため、銀行アプリと往復しても保持されます。
        </p>
        <SettlementTransferList
          mode="checklist"
          transfers={settlement.transfers}
          checkingTransferId={props.checkingTransferId}
          onToggle={props.onToggleTransfer}
        />
      </Card>

      {/* 3. 計算結果 */}
      <Card>
        <h2 className="font-bold text-sm text-text">計算結果</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">メイン口座の余り</dt>
            <dd
              className={`font-medium tabular-nums ${
                settlement.result.mainSurplus < 0 ? "text-danger" : "text-text"
              }`}
            >
              {formatSignedYen(settlement.result.mainSurplus)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">変動費の余り</dt>
            <dd
              className={`font-medium tabular-nums ${
                settlement.result.variableSurplus < 0 ? "text-danger" : "text-text"
              }`}
            >
              {formatSignedYen(settlement.result.variableSurplus)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">デビット支払い実績</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.result.debitSpent)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted">
              <span>未記録分</span>
              {settlement.result.unrecordedAmount < 0 ? <Badge tone="neutral">調整分</Badge> : null}
            </dt>
            <dd className="shrink-0 font-medium text-text tabular-nums">
              {formatSignedYen(settlement.result.unrecordedAmount)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-2">
            <dt className="text-muted">来月の変動費枠</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.input.nextVariableBudget)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted">
              <span>デビット口座への来月補充額</span>
              {settlement.result.debitRefill < 0 ? <Badge tone="warning">余剰回収</Badge> : null}
            </dt>
            <dd className="shrink-0 font-bold text-text tabular-nums">
              {formatSignedYen(settlement.result.debitRefill)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* 4. 確定時の入力スナップショット */}
      <Card>
        <h2 className="font-bold text-sm text-text">確定時の入力</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">今月の給料</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.input.salary)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">臨時収入</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.input.extraIncome)}
            </dd>
          </div>
          {settlement.input.extraIncomeMemo !== null && settlement.input.extraIncomeMemo !== "" ? (
            <div className="flex min-w-0 flex-col gap-1">
              <dt className="text-muted text-xs">臨時収入メモ</dt>
              <dd className="min-w-0 break-words rounded-control bg-surface-subtle p-2.5 text-text text-xs">
                {settlement.input.extraIncomeMemo}
              </dd>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">デビット精算時実残高</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.input.debitActualBalance)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted">
              <span className="break-words">{`${props.externalLabel} 実績`}</span>
              {externalEdited ? <Badge tone="warning">修正あり</Badge> : null}
            </dt>
            <dd className="shrink-0 font-medium text-text tabular-nums">
              {formatYen(settlement.input.externalActual)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="break-words text-muted text-xs">
              {`（参考：${props.externalLabel} 日次入力合計）`}
            </dt>
            <dd className="shrink-0 text-muted text-xs tabular-nums">
              {formatYen(settlement.input.externalRecordedTotal)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-2">
            <dt className="text-muted">来月の変動費枠</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.input.nextVariableBudget)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* 5. 確定した定期支出・臨時固定費（合計計算は画面で行わない：ui-design §7.2） */}
      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm text-text">確定した定期支出・臨時固定費</h2>
          <Badge tone="neutral">{`${settlement.input.costLines.length} 件`}</Badge>
        </div>
        {settlement.input.costLines.length === 0 ? (
          <p className="text-muted text-sm">確定した定期支出・臨時固定費はありません。</p>
        ) : (
          <ul className="flex min-w-0 flex-col divide-y divide-border">
            {keyCostLines(settlement.input.costLines).map(({ key, line }) => (
              <li
                key={key}
                className="flex min-w-0 items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="min-w-0 break-words font-medium text-sm text-text">
                    {line.name}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {costLineBadges(line.source).map((label) => (
                      <Badge key={label} tone="neutral">
                        {label}
                      </Badge>
                    ))}
                  </div>
                </div>
                <span className="shrink-0 font-bold text-sm text-text tabular-nums">
                  {formatYen(line.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </FocusShell>
  );
};
