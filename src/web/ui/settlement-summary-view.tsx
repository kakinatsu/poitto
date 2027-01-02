// 月次精算ウィザード Step 4（見込みの確認）と Step 5（完了とチェックリスト・直近取り消し）（ui-design §6.6）
import { formatSignedYen, formatYen } from "../format/yen";
import { BudgetLeftoverCard, type BudgetLeftoverView } from "./budget-leftover-card";
import { Badge, Banner } from "./feedback";
import { Button, Card } from "./parts";
import {
  type ChecklistTransferItem,
  type PlannedTransferItem,
  SettlementTransferList,
} from "./settlement-transfer-list";

export type BlockingReasonItem = {
  readonly message: string;
  readonly targetStep: 1 | 2 | 3 | null;
};

export type SweepAllocationView =
  | { readonly kind: "surplus"; readonly extraRepayment: number; readonly savings: number }
  | { readonly kind: "deficit"; readonly shortfall: number };

export type SweepRuleDisplay =
  | { readonly kind: "savings_only" }
  | { readonly kind: "fixed"; readonly label: string; readonly amount: number }
  | { readonly kind: "ratio"; readonly label: string; readonly ratioBp: number };

/** Step 4 に出す見込み（API の SettlementResult の値をそのまま渡す。画面では計算しない） */
export type PreviewResultView = {
  readonly netBalance: number;
  readonly unreflectedCostTotal: number;
  readonly expectedNetBalance: number;
  readonly unrecordedAmount: number;
  readonly totalSweep: number;
  readonly sweepReduction: number;
  readonly mainRemaining: number;
  readonly mainRequired: number;
  readonly fromSavingsTotal: number;
  readonly savingsNet: number;
  readonly allocation: SweepAllocationView;
  readonly transfers: readonly PlannedTransferItem[];
};

export const sweepTone = (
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

/** 記録漏れの 1 行と、その意味の補足（ui-design §6.6 Step 4 の 1） */
export const UnrecordedCard = (props: {
  readonly expectedNetBalance: number;
  readonly netBalance: number;
  readonly unreflectedCostTotal: number;
  readonly unrecordedAmount: number;
}) => (
  <Card>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold text-sm text-text">記録漏れ</h2>
      {props.unrecordedAmount < 0 ? <Badge tone="warning">マイナス</Badge> : null}
    </div>
    <p className="break-words text-sm text-text tabular-nums">
      {`見込み ${formatSignedYen(props.expectedNetBalance)} − 写した正味残高 ${formatSignedYen(props.netBalance)} ＝ 記録漏れ ${formatSignedYen(props.unrecordedAmount)}`}
    </p>
    {props.unreflectedCostTotal > 0 ? (
      <p className="break-words text-muted text-xs tabular-nums">
        {`正味残高から引いた、まだ引かれていない定期支出：${formatYen(props.unreflectedCostTotal)}`}
      </p>
    ) : null}
    <p className="text-muted text-xs">今月の変動費に入れます。</p>
    {props.unrecordedAmount < 0 ? (
      <p className="rounded-control bg-warning-soft p-3 text-warning text-xs">
        記録の重複・返金・臨時収入の入れ忘れなどの可能性があります。
      </p>
    ) : null}
  </Card>
);

/** 貯金から出した額が 1 円以上あるときの貯金内訳（Issue #182）。0 円なら何も出さない */
export const SavingsBreakdownRows = (props: {
  readonly allocation: SweepAllocationView;
  readonly fromSavingsTotal: number;
  readonly savingsNet: number;
}) => {
  if (props.fromSavingsTotal <= 0) {
    return null;
  }
  return (
    <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
      {props.allocation.kind === "deficit" ? (
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <dt className="text-muted">赤字補填</dt>
          <dd className="shrink-0 font-bold text-danger tabular-nums">
            {formatYen(props.allocation.shortfall)}
          </dd>
        </div>
      ) : (
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <dt className="text-muted">貯金へ回す額</dt>
          <dd className="shrink-0 font-bold text-text tabular-nums">
            {formatYen(props.allocation.savings)}
          </dd>
        </div>
      )}
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <dt className="text-muted">貯金から出した額</dt>
        <dd className="shrink-0 font-bold text-text tabular-nums">
          {formatYen(props.fromSavingsTotal)}
        </dd>
      </div>
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <dt className="text-muted">差し引き</dt>
        <dd className="shrink-0 font-bold text-text tabular-nums">
          {formatSignedYen(props.savingsNet)}
        </dd>
      </div>
    </dl>
  );
};

const AllocationRows = (props: {
  readonly allocation: Extract<SweepAllocationView, { readonly kind: "surplus" }>;
  readonly repaymentLabel: string | null;
  readonly fromSavingsTotal: number;
  readonly savingsNet: number;
}) => (
  <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
    {props.repaymentLabel === null ? null : (
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <dt className="min-w-0 flex-1 break-words text-muted">
          {`追加返済（${props.repaymentLabel}）`}
        </dt>
        <dd className="shrink-0 font-bold text-text tabular-nums">
          {formatYen(props.allocation.extraRepayment)}
        </dd>
      </div>
    )}
    {props.fromSavingsTotal > 0 ? (
      <>
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <dt className="text-muted">貯金へ回す額</dt>
          <dd className="shrink-0 font-bold text-text tabular-nums">
            {formatYen(props.allocation.savings)}
          </dd>
        </div>
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <dt className="text-muted">貯金から出した額</dt>
          <dd className="shrink-0 font-bold text-text tabular-nums">
            {formatYen(props.fromSavingsTotal)}
          </dd>
        </div>
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <dt className="text-muted">差し引き</dt>
          <dd className="shrink-0 font-bold text-text tabular-nums">
            {formatSignedYen(props.savingsNet)}
          </dd>
        </div>
      </>
    ) : (
      <div className="flex min-w-0 items-baseline justify-between gap-2">
        <dt className="text-muted">貯金</dt>
        <dd className="font-bold text-text tabular-nums">{formatYen(props.allocation.savings)}</dd>
      </div>
    )}
  </dl>
);

type Step4Props = {
  readonly blockingItems: readonly BlockingReasonItem[];
  readonly previewReady: PreviewResultView | null;
  readonly sweepRule: SweepRuleDisplay;
  readonly onJumpToStep: (step: 1 | 2 | 3) => void;
  readonly onReload: () => void;
};

/** Step 4「見込みの確認」（ui-design §6.6） */
export const Step4PreviewView = (props: Step4Props) => {
  if (props.blockingItems.length > 0) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <Banner
          tone="danger"
          title="まだ精算を確定できません"
          message="次の項目を確認・修正してください。"
          items={props.blockingItems.map((item, index) => {
            const target = item.targetStep;
            return {
              key: `${index}-${item.message}`,
              message: item.message,
              actionLabel: target !== null ? `Step ${target} へ` : "再読み込み",
              onAction: () => {
                if (target !== null) {
                  props.onJumpToStep(target);
                } else {
                  props.onReload();
                }
              },
            };
          })}
        />
      </div>
    );
  }

  if (props.previewReady === null) {
    return null;
  }

  const result = props.previewReady;
  const tone = sweepTone(result.totalSweep, result.allocation.kind);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <UnrecordedCard
        expectedNetBalance={result.expectedNetBalance}
        netBalance={result.netBalance}
        unreflectedCostTotal={result.unreflectedCostTotal}
        unrecordedAmount={result.unrecordedAmount}
      />

      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-muted text-sm">今月の総スイープ額</span>
          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
        </div>
        <p className={`font-bold text-hero tabular-nums wrap-anywhere ${tone.textClass}`}>
          {formatSignedYen(result.totalSweep)}
        </p>
        {result.sweepReduction > 0 ? (
          <p className="text-muted text-xs">
            {`カード未払い・未反映の定期支出を残すため、${formatYen(result.sweepReduction)} 減らしました。`}
          </p>
        ) : null}
        {result.allocation.kind === "deficit" ? (
          <>
            <p className="rounded-control bg-danger-soft p-3 text-danger text-xs">
              {`来月枠は削らず貯金口座から補填します（補填額 ${formatYen(result.allocation.shortfall)}）。`}
            </p>
            <SavingsBreakdownRows
              allocation={result.allocation}
              fromSavingsTotal={result.fromSavingsTotal}
              savingsNet={result.savingsNet}
            />
          </>
        ) : (
          <AllocationRows
            allocation={result.allocation}
            repaymentLabel={props.sweepRule.kind === "savings_only" ? null : props.sweepRule.label}
            fromSavingsTotal={result.fromSavingsTotal}
            savingsNet={result.savingsNet}
          />
        )}
      </Card>

      <Card>
        <h2 className="font-bold text-sm text-text">メイン口座に残す額</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">振替のあとに残る額</dt>
            <dd
              className={`font-bold tabular-nums ${result.mainRemaining < 0 ? "text-danger" : "text-text"}`}
            >
              {formatSignedYen(result.mainRemaining)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="min-w-0 flex-1 break-words text-muted">うち未払いなどに充てる額</dt>
            <dd className="shrink-0 font-medium text-text tabular-nums">
              {formatYen(result.mainRequired)}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="font-bold text-sm text-text">銀行振替の予定</h2>
        <SettlementTransferList
          mode="preview"
          transfers={result.transfers}
          isDeficit={result.allocation.kind === "deficit"}
        />
      </Card>
    </div>
  );
};

type Step5Props = {
  readonly budgetLeftover: BudgetLeftoverView;
  readonly unrecordedAmount: number;
  readonly totalSweep: number;
  readonly nextVariableBudget: number;
  readonly mainRemaining: number;
  readonly fromSavingsTotal: number;
  readonly savingsNet: number;
  readonly allocation: SweepAllocationView;
  readonly transfers: readonly ChecklistTransferItem[];
  readonly checkingTransferId: number | null;
  readonly busy: boolean;
  readonly onToggleTransfer: (transferId: number, checked: boolean) => void;
  readonly onOpenUndo: () => void;
};

/** Step 5「完了とチェックリスト」（ui-design §6.6） */
export const Step5CompleteView = (props: Step5Props) => {
  const tone = sweepTone(props.totalSweep, props.allocation.kind);
  const doneCount = props.transfers.filter((item) => item.checkedAt !== null).length;
  const totalCount = props.transfers.length;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Banner
        tone="success"
        title="今月の精算を確定しました"
        message="銀行アプリで下の振替を実行し、終わった項目にチェックを入れてください。"
      />

      <BudgetLeftoverCard leftover={props.budgetLeftover} />

      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm text-text">今月のまとめ</h2>
          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
        </div>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">記録漏れ</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatSignedYen(props.unrecordedAmount)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">総スイープ額</dt>
            <dd className={`font-bold text-lg tabular-nums ${tone.textClass}`}>
              {formatSignedYen(props.totalSweep)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">来月の変動費の枠</dt>
            <dd className="font-bold text-text tabular-nums">
              {formatYen(props.nextVariableBudget)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">メイン口座に残る額</dt>
            <dd
              className={`font-medium tabular-nums ${props.mainRemaining < 0 ? "text-danger" : "text-text"}`}
            >
              {formatSignedYen(props.mainRemaining)}
            </dd>
          </div>
        </dl>
        <SavingsBreakdownRows
          allocation={props.allocation}
          fromSavingsTotal={props.fromSavingsTotal}
          savingsNet={props.savingsNet}
        />
      </Card>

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
        <p className="text-muted text-xs">
          チェックした振替は、次回の精算で「前回の外への振替」として使います。
        </p>
        <SettlementTransferList
          mode="checklist"
          transfers={props.transfers}
          isDeficit={props.allocation.kind === "deficit"}
          checkingTransferId={props.checkingTransferId}
          onToggle={props.onToggleTransfer}
        />
      </Card>

      <Card variant="subtle">
        <h2 className="font-bold text-sm text-text">精算をやり直す</h2>
        <p className="text-muted text-xs">
          次のサイクルに支出をまだ記録していない場合に限り、直近の精算を取り消して下書きへ戻せます。
        </p>
        <div className="flex">
          <Button variant="secondary" disabled={props.busy} onClick={props.onOpenUndo}>
            直近の精算を取り消す
          </Button>
        </div>
      </Card>
    </div>
  );
};
