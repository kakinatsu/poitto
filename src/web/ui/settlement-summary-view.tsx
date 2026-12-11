// 月次精算ウィザード Step 5（見込み確認・確定）と Step 6（完了・振替チェックリスト・直近取り消し）（ui-design §6.6）
import { formatSignedYen, formatYen } from "../format/yen";
import { Badge, Banner } from "./feedback";
import { Button, Card } from "./parts";
import {
  type ChecklistTransferItem,
  type PlannedTransferItem,
  SettlementTransferList,
} from "./settlement-transfer-list";

export type BlockingReasonItem = {
  readonly message: string;
  readonly targetStep: 1 | 2 | 3 | 4 | null;
};

export type SweepAllocationView =
  | { readonly kind: "surplus"; readonly extraRepayment: number; readonly savings: number }
  | { readonly kind: "deficit"; readonly shortfall: number };

export type SweepRuleDisplay =
  | { readonly kind: "savings_only" }
  | { readonly kind: "fixed"; readonly label: string; readonly amount: number }
  | { readonly kind: "ratio"; readonly label: string; readonly ratioBp: number };

export type PreviewResultView = {
  readonly debitSpent: number;
  readonly unrecordedAmount: number;
  readonly mainSurplus: number;
  readonly variableSurplus: number;
  readonly totalSweep: number;
  readonly debitRefill: number;
  readonly allocation: SweepAllocationView;
  readonly transfers: readonly PlannedTransferItem[];
};

type Step5Props = {
  readonly blockingItems: readonly BlockingReasonItem[];
  readonly previewReady: PreviewResultView | null;
  readonly nextVariableBudget: number;
  readonly sweepRule: SweepRuleDisplay;
  readonly onJumpToStep: (step: 1 | 2 | 3 | 4) => void;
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

export const Step5PreviewView = (props: Step5Props) => {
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

  const { previewReady: result } = props;
  const tone = sweepTone(result.totalSweep, result.allocation.kind);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-muted text-sm">今月の総スイープ額</span>
          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
        </div>
        <p className={`font-bold text-hero tabular-nums wrap-anywhere ${tone.textClass}`}>
          {formatSignedYen(result.totalSweep)}
        </p>

        {result.allocation.kind === "deficit" ? (
          <p className="rounded-control bg-danger-soft p-3 text-danger text-xs">
            {`来月枠は削らず貯金口座から補填します（補填額 ${formatYen(result.allocation.shortfall)}）。`}
          </p>
        ) : (
          <dl className="flex flex-col gap-1.5 border-t border-border pt-3 text-sm">
            {props.sweepRule.kind === "savings_only" ? null : (
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <dt className="min-w-0 flex-1 break-words text-muted">
                  {`追加返済（${props.sweepRule.label}）`}
                </dt>
                <dd className="shrink-0 font-bold text-text tabular-nums">
                  {formatYen(result.allocation.extraRepayment)}
                </dd>
              </div>
            )}
            <div className="flex min-w-0 items-baseline justify-between gap-2">
              <dt className="text-muted">貯金</dt>
              <dd className="font-bold text-text tabular-nums">
                {formatYen(result.allocation.savings)}
              </dd>
            </div>
          </dl>
        )}
      </Card>

      <Card>
        <h2 className="font-bold text-sm text-text">計算の内訳</h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">メイン口座の余り</dt>
            <dd
              className={`font-medium tabular-nums ${
                result.mainSurplus < 0 ? "text-danger" : "text-text"
              }`}
            >
              {formatSignedYen(result.mainSurplus)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">変動費の余り</dt>
            <dd
              className={`font-medium tabular-nums ${
                result.variableSurplus < 0 ? "text-danger" : "text-text"
              }`}
            >
              {formatSignedYen(result.variableSurplus)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">デビット支払い実績</dt>
            <dd className="font-medium text-text tabular-nums">{formatYen(result.debitSpent)}</dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted">
              <span>未記録分</span>
              {result.unrecordedAmount < 0 ? <Badge tone="neutral">調整分</Badge> : null}
            </dt>
            <dd className="shrink-0 font-medium text-text tabular-nums">
              {formatSignedYen(result.unrecordedAmount)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-2">
            <dt className="text-muted">来月の変動費枠</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatYen(props.nextVariableBudget)}
            </dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <dt className="flex min-w-0 flex-wrap items-center gap-1.5 text-muted">
              <span>デビット口座への来月補充額</span>
              {result.debitRefill < 0 ? <Badge tone="warning">余剰回収</Badge> : null}
            </dt>
            <dd className="shrink-0 font-bold text-text tabular-nums">
              {formatSignedYen(result.debitRefill)}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <div className="flex flex-col gap-1">
          <h2 className="font-bold text-sm text-text">銀行振替の予定</h2>
          <p className="text-muted text-xs">
            「精算を確定する」を押すと、下の振替チェックリストが保存されます。
          </p>
        </div>
        <SettlementTransferList mode="preview" transfers={result.transfers} />
      </Card>
    </div>
  );
};

type Step6Props = {
  readonly totalSweep: number;
  readonly debitRefill: number;
  readonly nextVariableBudget: number;
  readonly allocation: SweepAllocationView;
  readonly transfers: readonly ChecklistTransferItem[];
  readonly checkingTransferId: number | null;
  readonly busy: boolean;
  readonly onToggleTransfer: (transferId: number, checked: boolean) => void;
  readonly onOpenUndo: () => void;
};

export const Step6CompleteView = (props: Step6Props) => {
  const tone = sweepTone(props.totalSweep, props.allocation.kind);
  const doneCount = props.transfers.filter((item) => item.checkedAt !== null).length;
  const totalCount = props.transfers.length;
  const extraRepayTransfer = props.transfers.find((item) => item.kind === "extra_repayment");

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Banner
        tone="success"
        title="今月の精算を確定しました"
        message="銀行アプリで下の振替を実行し、終わった項目にチェックを入れてください。"
      />

      <Card>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-sm text-text">今月のサマリ</h2>
          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
        </div>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">総スイープ額</dt>
            <dd className={`font-bold text-lg tabular-nums ${tone.textClass}`}>
              {formatSignedYen(props.totalSweep)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">来月の変動費枠</dt>
            <dd className="font-bold text-text tabular-nums">
              {formatYen(props.nextVariableBudget)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="text-muted">デビット口座への来月補充額</dt>
            <dd className="font-medium text-text tabular-nums">
              {formatSignedYen(props.debitRefill)}
            </dd>
          </div>
          {props.allocation.kind === "deficit" ? (
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-muted">貯金口座からの補填額</dt>
              <dd className="font-bold text-danger tabular-nums">
                {formatYen(props.allocation.shortfall)}
              </dd>
            </div>
          ) : (
            <>
              {extraRepayTransfer !== undefined || props.allocation.extraRepayment > 0 ? (
                <div className="flex min-w-0 items-baseline justify-between gap-2">
                  <dt className="min-w-0 flex-1 break-words text-muted">
                    {extraRepayTransfer !== undefined &&
                    extraRepayTransfer.kind === "extra_repayment"
                      ? `追加返済（${extraRepayTransfer.label}）`
                      : "追加返済"}
                  </dt>
                  <dd className="shrink-0 font-medium text-text tabular-nums">
                    {formatYen(props.allocation.extraRepayment)}
                  </dd>
                </div>
              ) : null}
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted">貯金</dt>
                <dd className="font-medium text-text tabular-nums">
                  {formatYen(props.allocation.savings)}
                </dd>
              </div>
            </>
          )}
        </dl>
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
          チェック状態は自動で保存されるため、銀行アプリと往復しても保持されます。
        </p>
        <SettlementTransferList
          mode="checklist"
          transfers={props.transfers}
          checkingTransferId={props.checkingTransferId}
          onToggle={props.onToggleTransfer}
        />
      </Card>

      <Card variant="subtle">
        <h2 className="font-bold text-sm text-text">精算をやり直す</h2>
        <p className="text-muted text-xs">
          次のサイクルに支出や途中補充をまだ記録していない場合に限り、直近の精算を取り消して下書きへ戻せます。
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
