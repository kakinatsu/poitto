// 精算ハブ＆履歴一覧画面（/settlements、要件 §5.3-6・§5.6、ui-design §6.7）
import { formatSettlementTitle, formatShortDate } from "../format/date";
import { formatSignedYen, formatYen } from "../format/yen";
import { leftoverLabel } from "./budget-leftover-card";
import { ConfirmDialog } from "./dialog";
import { Badge, Banner, EmptyState } from "./feedback";
import { ChevronRightIcon } from "./icons";
import { Button, Card } from "./parts";
import { type SweepAllocationView, sweepTone } from "./settlement-summary-view";
import { type ChecklistTransferItem, SettlementTransferList } from "./settlement-transfer-list";
import { AppShell, type NavTab } from "./shell";

export type SettlementHubHistoryItem = {
  readonly id: number;
  readonly cycleId: number;
  readonly completedAt: string;
  readonly payMonth: { readonly year: number; readonly month: number } | null;
  readonly unrecordedAmount: number;
  readonly budgetLeftoverTotal: number;
  readonly totalSweep: number;
  readonly allocationKind: SweepAllocationView["kind"];
  readonly transfers: readonly ChecklistTransferItem[];
};

type Props = {
  readonly settlementTargetDate: string;
  readonly settlementDue: boolean;
  readonly settlementNotice: boolean;
  readonly draftStep: number | null;
  readonly fromSavingsTotal: number;
  readonly latest: SettlementHubHistoryItem | null;
  readonly history: readonly SettlementHubHistoryItem[];
  readonly checkingTransferId: number | null;
  readonly undoing: boolean;
  readonly undoConfirmOpen: boolean;
  readonly bannerError: string | null;
  readonly bannerReload: boolean;
  readonly onNavigateTab: (tab: NavTab) => void;
  readonly onQuickRecord: () => void;
  readonly onStartOrResumeWizard: () => void;
  readonly onOpenDetail: (settlementId: number) => void;
  readonly onToggleLatestTransfer: (
    settlementId: number,
    transferId: number,
    checked: boolean,
  ) => void;
  readonly onOpenUndo: () => void;
  readonly onConfirmUndo: () => void;
  readonly onCancelUndo: () => void;
  readonly onReload: () => void;
};

const clampWizardStep = (step: number): number => {
  if (step < 1) {
    return 1;
  }
  if (step > 5) {
    return 5;
  }
  return step;
};

const LatestTransferStatusBadge = ({
  transfers,
}: {
  readonly transfers: readonly ChecklistTransferItem[];
}) => {
  if (transfers.length === 0) {
    return <Badge tone="neutral">振替なし</Badge>;
  }
  const remaining = transfers.filter((item) => item.checkedAt === null).length;
  if (remaining > 0) {
    return <Badge tone="warning">{`未完了 ${remaining} 件`}</Badge>;
  }
  return <Badge tone="success">すべて完了</Badge>;
};

const HistoryTransferBadge = ({
  transfers,
}: {
  readonly transfers: readonly ChecklistTransferItem[];
}) => {
  const totalCount = transfers.length;
  if (totalCount === 0) {
    return <Badge tone="neutral">振替なし</Badge>;
  }
  const doneCount = transfers.filter((item) => item.checkedAt !== null).length;
  if (doneCount === totalCount) {
    return <Badge tone="success">{`振替完了 ${doneCount}/${totalCount}`}</Badge>;
  }
  return <Badge tone="warning">{`振替 ${doneCount}/${totalCount}`}</Badge>;
};

export const SettlementHubView = (props: Props) => {
  const { latest } = props;
  const shortTarget = formatShortDate(props.settlementTargetDate);
  const clampedDraftStep = props.draftStep === null ? null : clampWizardStep(props.draftStep);

  return (
    <>
      <AppShell
        title="精算"
        activeTab="settlements"
        settlementNotice={props.settlementNotice}
        onNavigate={props.onNavigateTab}
        onQuickRecord={props.onQuickRecord}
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

        {/* 1. 今月の精算カード */}
        <Card>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-base text-text">今月の精算</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {clampedDraftStep !== null ? <Badge tone="primary">下書きあり</Badge> : null}
              {props.settlementDue ? <Badge tone="warning">精算時期</Badge> : null}
            </div>
          </div>
          <p className="text-muted text-sm tabular-nums">
            {clampedDraftStep !== null
              ? `Step ${clampedDraftStep} / 5 まで進んでいます。続きから精算を再開できます（精算目安 ${shortTarget}）。`
              : props.settlementDue
                ? `精算時期です（目安 ${shortTarget}）。今月の精算を進められます。`
                : `精算目安は ${shortTarget} です。必要なときはいつでも精算を始められます。`}
          </p>
          <button
            type="button"
            disabled={props.undoing}
            onClick={props.onStartOrResumeWizard}
            className="min-h-11 w-full break-words rounded-control bg-primary px-4 py-2 font-bold text-on-primary text-sm tabular-nums disabled:opacity-50"
          >
            {clampedDraftStep !== null
              ? `下書きから再開する（Step ${clampedDraftStep} / 5）`
              : "今月の精算をはじめる"}
          </button>
        </Card>

        {props.fromSavingsTotal > 0 ? (
          <Card variant="subtle">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <span className="text-muted text-xs">貯金から出した額（累計）</span>
              <span className="shrink-0 font-bold text-sm text-text tabular-nums wrap-anywhere">
                {formatYen(props.fromSavingsTotal)}
              </span>
            </div>
          </Card>
        ) : null}

        {/* 2. 最新の振替チェックリストカード（直近完了済み精算がある場合） */}
        {latest === null ? null : (
          <Card>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-base text-text">最新の振替チェックリスト</h2>
              <LatestTransferStatusBadge transfers={latest.transfers} />
            </div>

            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-control bg-surface-subtle p-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-sm text-text tabular-nums">
                  {formatSettlementTitle(latest.payMonth, latest.completedAt)}
                </span>
                <span className="text-sm text-text tabular-nums">
                  {`記録漏れ ${formatSignedYen(latest.unrecordedAmount)}`}
                </span>
                <span className="text-sm text-text tabular-nums">
                  {"総スイープ額 "}
                  <strong className={sweepTone(latest.totalSweep, latest.allocationKind).textClass}>
                    {formatSignedYen(latest.totalSweep)}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => props.onOpenDetail(latest.id)}
                className="min-h-11 shrink-0 rounded-control border border-border-strong bg-surface px-3 py-2 font-medium text-sm text-text"
              >
                詳細を見る
              </button>
            </div>

            <p className="text-muted text-xs">
              チェック状態は自動で保存されるため、銀行アプリと往復しても保持されます。
            </p>

            <SettlementTransferList
              mode="checklist"
              transfers={latest.transfers}
              isDeficit={latest.allocationKind === "deficit"}
              checkingTransferId={props.checkingTransferId}
              onToggle={(transferId, checked) =>
                props.onToggleLatestTransfer(latest.id, transferId, checked)
              }
            />

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <p className="text-muted text-xs">
                次のサイクルに支出をまだ記録していない場合に限り、直近の精算を取り消して下書きへ戻せます。
              </p>
              <div className="flex">
                <Button
                  variant="secondary"
                  disabled={props.undoing || props.checkingTransferId !== null}
                  onClick={props.onOpenUndo}
                >
                  直近の精算を取り消す
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* 3. 過去の精算履歴一覧 */}
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h2 className="font-bold text-base text-text">過去の精算履歴</h2>
            <span className="text-muted text-xs tabular-nums">{`${props.history.length} 件`}</span>
          </div>

          {props.history.length === 0 ? (
            <EmptyState
              title="完了した精算はまだありません"
              description="今月の精算を確定すると、ここに履歴と振替チェックリストが表示されます。"
            />
          ) : (
            <ul className="flex min-w-0 flex-col gap-2">
              {props.history.map((item, index) => {
                const tone = sweepTone(item.totalSweep, item.allocationKind);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => props.onOpenDetail(item.id)}
                      className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-text tabular-nums">
                            {formatSettlementTitle(item.payMonth, item.completedAt)}
                          </span>
                          {index === 0 ? <Badge tone="primary">最新</Badge> : null}
                          <Badge tone={tone.badgeTone}>{tone.label}</Badge>
                          <HistoryTransferBadge transfers={item.transfers} />
                        </div>
                        <span className="text-muted text-xs tabular-nums">
                          {`記録漏れ ${formatSignedYen(item.unrecordedAmount)}`}
                        </span>
                        <span className="text-muted text-xs tabular-nums">
                          {`${leftoverLabel(item.budgetLeftoverTotal)} `}
                          <strong
                            className={item.budgetLeftoverTotal < 0 ? "text-danger" : "text-text"}
                          >
                            {formatSignedYen(item.budgetLeftoverTotal)}
                          </strong>
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={`font-bold text-base tabular-nums ${tone.textClass}`}>
                          {formatSignedYen(item.totalSweep)}
                        </span>
                        <span className="text-muted">
                          <ChevronRightIcon size="sm" />
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </AppShell>

      <ConfirmDialog
        open={props.undoConfirmOpen}
        title="直近の精算を取り消しますか？"
        description="実行時点の直近の精算を取り消して下書きへ戻します。すでに銀行アプリで振替済みの場合は手動調整が必要です。"
        confirmLabel={props.undoing ? "取り消しています…" : "取り消して下書きへ戻す"}
        cancelLabel="やめる"
        tone="danger"
        dismissible={false}
        busy={props.undoing}
        onConfirm={props.onConfirmUndo}
        onCancel={props.onCancelUndo}
      />
    </>
  );
};
