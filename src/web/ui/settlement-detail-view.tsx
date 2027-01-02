// 精算詳細画面（/settlements/:id、要件 §5.6、ui-design §6.7）。個別 ID 画面には取り消しボタンを置かない
import { formatSettlementTitle } from "../format/date";
import { formatSignedYen, formatYen } from "../format/yen";
import { BudgetLeftoverCard, type BudgetLeftoverView } from "./budget-leftover-card";
import { Badge, Banner } from "./feedback";
import { Card } from "./parts";
import type { CostGroupLabelKey } from "./settlement-steps-view";
import {
  SavingsBreakdownRows,
  type SweepAllocationView,
  sweepTone,
} from "./settlement-summary-view";
import { type ChecklistTransferItem, SettlementTransferList } from "./settlement-transfer-list";
import { FocusShell } from "./shell";

export type ConfirmedCostLineSourceView =
  | {
      readonly kind: "recurring_cost";
      readonly recurringCostId: number;
      readonly ruleKind: "fixed" | "annual_reserve" | "variable" | "occasional";
      readonly costGroup: CostGroupLabelKey;
    }
  | { readonly kind: "adhoc" };

export type ConfirmedCostLineView = {
  readonly source: ConfirmedCostLineSourceView;
  readonly name: string;
  readonly amount: number;
};

/** 写した残高一式（要件 §5.3-3） */
export type SettlementBalancesView = {
  readonly main: number;
  readonly debit: number;
  readonly suica: number;
  readonly paypay: number;
  readonly cash: number;
  readonly cards: readonly {
    readonly cardId: number;
    readonly name: string;
    readonly unpaid: number;
  }[];
};

export type SettlementDetailViewData = {
  readonly id: number;
  readonly completedAt: string;
  readonly payMonth: { readonly year: number; readonly month: number } | null;
  readonly input: {
    readonly salary: number;
    readonly extraIncome: number;
    readonly extraIncomeMemo: string | null;
    readonly costLines: readonly ConfirmedCostLineView[];
    readonly balances: SettlementBalancesView;
    readonly nextVariableBudget: number;
  };
  readonly result: {
    readonly netBalance: number;
    readonly unreflectedCostTotal: number;
    readonly expectedNetBalance: number;
    readonly unrecordedAmount: number;
    readonly totalSweep: number;
    readonly mainRequired: number;
    readonly mainRemaining: number;
    readonly fromSavingsTotal: number;
    readonly savingsNet: number;
    readonly allocation: SweepAllocationView;
  };
  readonly budgetLeftover: BudgetLeftoverView;
  readonly transfers: readonly ChecklistTransferItem[];
};

type Props = {
  readonly settlement: SettlementDetailViewData;
  readonly checkingTransferId: number | null;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly onToggleTransfer: (transferId: number, checked: boolean) => void;
  readonly onBack: () => void;
  readonly onReload: () => void;
};

const ruleKindLabel = (
  ruleKind: "fixed" | "annual_reserve" | "variable" | "occasional",
): string => {
  switch (ruleKind) {
    case "fixed":
      return "毎月定額";
    case "annual_reserve":
      return "まとめ払い積立";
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
  const title = formatSettlementTitle(settlement.payMonth, settlement.completedAt);
  const { balances } = settlement.input;

  return (
    <FocusShell title={title} backLabel="精算" onBack={props.onBack}>
      {props.bannerError === null ? null : (
        <Banner
          tone="danger"
          message={props.bannerError}
          {...(props.bannerReload
            ? { action: { label: "再読み込み", onClick: props.onReload } }
            : {})}
        />
      )}

      <BudgetLeftoverCard leftover={settlement.budgetLeftover} />

      {/* 1. 総スイープ額・配分サマリ */}
      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="text-muted text-xs">総スイープ額</span>
          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
        </div>
        <p className={`font-bold text-hero tabular-nums wrap-anywhere ${tone.textClass}`}>
          {formatSignedYen(settlement.result.totalSweep)}
        </p>

        {settlement.result.allocation.kind === "deficit" ? (
          <>
            <p className="rounded-control bg-danger-soft p-3 text-danger text-xs tabular-nums">
              {`来月枠は削らず貯金口座から補填しました（補填額 ${formatYen(settlement.result.allocation.shortfall)}）。`}
            </p>
            <SavingsBreakdownRows
              allocation={settlement.result.allocation}
              fromSavingsTotal={settlement.result.fromSavingsTotal}
              savingsNet={settlement.result.savingsNet}
            />
          </>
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
            {settlement.result.fromSavingsTotal > 0 ? (
              <>
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="text-muted">貯金へ回す額</dt>
                  <dd className="shrink-0 font-bold text-text tabular-nums">
                    {formatYen(settlement.result.allocation.savings)}
                  </dd>
                </div>
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="text-muted">貯金から出した額</dt>
                  <dd className="shrink-0 font-bold text-text tabular-nums">
                    {formatYen(settlement.result.fromSavingsTotal)}
                  </dd>
                </div>
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="text-muted">差し引き</dt>
                  <dd className="shrink-0 font-bold text-text tabular-nums">
                    {formatSignedYen(settlement.result.savingsNet)}
                  </dd>
                </div>
              </>
            ) : (
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <dt className="text-muted">貯金</dt>
                <dd className="font-bold text-text tabular-nums">
                  {formatYen(settlement.result.allocation.savings)}
                </dd>
              </div>
            )}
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
          チェックはすぐに保存されるので、銀行アプリと行き来しても消えません。
        </p>
        <SettlementTransferList
          mode="checklist"
          transfers={settlement.transfers}
          isDeficit={settlement.result.allocation.kind === "deficit"}
          checkingTransferId={props.checkingTransferId}
          onToggle={props.onToggleTransfer}
        />
      </Card>

      {/* 3. 計算結果（API の値をそのまま表示する。ui-design §7.2） */}
      <Card>
        <h2 className="font-bold text-sm text-text">計算結果</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">正味残高（写した残高から）</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatSignedYen(settlement.result.netBalance)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">見込み</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatSignedYen(settlement.result.expectedNetBalance)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted">
              <span>記録漏れ</span>
              {settlement.result.unrecordedAmount < 0 ? (
                <Badge tone="warning">マイナス</Badge>
              ) : null}
            </dt>
            <dd className="shrink-0 font-medium text-text tabular-nums">
              {formatSignedYen(settlement.result.unrecordedAmount)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">総スイープ額</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatSignedYen(settlement.result.totalSweep)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">メイン口座に必要な額</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.result.mainRequired)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">メイン口座に残る額</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatSignedYen(settlement.result.mainRemaining)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* 4. 確定時の入力 */}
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
            <dt className="text-muted">来月の変動費の枠</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(settlement.input.nextVariableBudget)}
            </dd>
          </div>
        </dl>
      </Card>

      {/* 5. 写した残高 */}
      <Card>
        <h2 className="font-bold text-sm text-text">写した残高</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">メイン口座</dt>
            <dd className="font-medium text-text tabular-nums">{formatYen(balances.main)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">デビット口座</dt>
            <dd className="font-medium text-text tabular-nums">{formatYen(balances.debit)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">Suica</dt>
            <dd className="font-medium text-text tabular-nums">{formatYen(balances.suica)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">PayPay</dt>
            <dd className="font-medium text-text tabular-nums">{formatYen(balances.paypay)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">現金</dt>
            <dd className="font-medium text-text tabular-nums">{formatYen(balances.cash)}</dd>
          </div>
          {balances.cards.map((card) => (
            <div key={card.cardId} className="flex min-w-0 items-baseline justify-between gap-2">
              <dt className="min-w-0 flex-1 break-words text-muted">{`${card.name}の未払い`}</dt>
              <dd className="shrink-0 font-medium text-text tabular-nums">
                {formatYen(card.unpaid)}
              </dd>
            </div>
          ))}
          {settlement.result.unreflectedCostTotal > 0 ? (
            <div className="flex min-w-0 items-baseline justify-between gap-2">
              <dt className="min-w-0 flex-1 break-words text-muted">まだ引かれていない定期支出</dt>
              <dd className="shrink-0 font-medium text-text tabular-nums">
                {formatYen(settlement.result.unreflectedCostTotal)}
              </dd>
            </div>
          ) : null}
        </dl>
      </Card>

      {/* 6. 確定した定期支出・臨時固定費（合計計算は画面で行わない：ui-design §7.2） */}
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
