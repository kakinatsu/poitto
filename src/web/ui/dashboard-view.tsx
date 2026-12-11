// ホーム（ダッシュボード `/`、ui-design §6.2）：上から 3 層＋精算時期バナー
import type { ReactNode } from "react";
import { formatShortDate } from "../format/date";
import { formatYen } from "../format/yen";
import { Badge, Banner, ProgressBar, Toast } from "./feedback";
import { Card } from "./parts";
import { AppShell, type NavTab } from "./shell";

export type PaceView =
  | { readonly kind: "on_track"; readonly daysLeft: number; readonly perDay: number }
  | { readonly kind: "settlement_due"; readonly perDay: number };

export type CategoryLimitView = {
  readonly id: number;
  readonly name: string;
  readonly limit: number;
  readonly remaining: number;
  readonly over: boolean;
};

export type RecordedNotice = {
  readonly amount: number;
  readonly categoryName: string;
};

type Props = {
  readonly cycleStartedOn: string;
  readonly settlementTargetDate: string;
  readonly spendableRemaining: number;
  readonly pace: PaceView;
  readonly debitBalance: number;
  readonly external: { readonly label: string; readonly total: number };
  readonly categoryLimits: readonly CategoryLimitView[];
  readonly dailyCap: {
    readonly amount: number;
    readonly todayRemaining: number;
    readonly weekRemaining: number;
  } | null;
  readonly recorded: RecordedNotice | null;
  readonly onDismissRecorded: () => void;
  readonly onNavigateTab: (tab: NavTab) => void;
  readonly onOpenQuickRecord: () => void;
  readonly onOpenSettlement: () => void;
  readonly quickRecordSheet: ReactNode;
};

// 個別枠プログレスバーの描画幅補助のみ（0〜100% クランプ。消費額の金額計算・表示は行わない：ui-design §7.2）
const usagePercent = (remaining: number, limit: number, over: boolean): number =>
  limit <= 0 ? (over ? 100 : 0) : ((limit - remaining) / limit) * 100;

export const DashboardView = (props: Props) => {
  const showPaceCard = props.dailyCap !== null || props.categoryLimits.length > 0;
  const shortTarget = formatShortDate(props.settlementTargetDate);

  return (
    <>
      <AppShell
        title="ホーム"
        topTrailing={<Badge tone="neutral">{`${formatShortDate(props.cycleStartedOn)}〜`}</Badge>}
        activeTab="home"
        settlementNotice={props.pace.kind === "settlement_due"}
        onNavigate={props.onNavigateTab}
        onQuickRecord={props.onOpenQuickRecord}
      >
        {props.pace.kind === "settlement_due" ? (
          <Banner
            tone="warning"
            message={`精算時期です（目安 ${shortTarget}）`}
            action={{ label: "精算へ →", onClick: props.onOpenSettlement }}
          />
        ) : null}

        {/* 第 1 層：全体の残り Hero カード */}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-muted text-sm">実質あと使える額</span>
            {props.spendableRemaining < 0 ? <Badge tone="danger">予算超過</Badge> : null}
          </div>
          <p
            className={`font-bold text-hero tabular-nums wrap-anywhere ${
              props.spendableRemaining < 0 ? "text-danger" : "text-text"
            }`}
          >
            {formatYen(props.spendableRemaining)}
          </p>
          <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-muted text-xs">精算目安</span>
              <span className="break-words font-medium text-sm text-text tabular-nums">
                {props.pace.kind === "on_track"
                  ? `${shortTarget}（あと ${props.pace.daysLeft} 日）`
                  : `精算時期（${shortTarget}）`}
              </span>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="text-muted text-xs">
                {props.pace.kind === "on_track" ? "1 日目安" : "本日使える目安"}
              </span>
              <span
                className={`font-bold text-sm tabular-nums wrap-anywhere ${
                  props.pace.perDay < 0 ? "text-danger" : "text-text"
                }`}
              >
                {formatYen(props.pace.perDay)}
              </span>
            </div>
          </div>
        </Card>

        {/* 第 2 層：用途・期間ペースカード（1 日上限も個別枠も無ければ省略） */}
        {showPaceCard ? (
          <Card>
            {props.dailyCap === null ? null : (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold text-sm text-text">日次・週次ペース</span>
                  <span className="font-medium text-muted text-xs tabular-nums">
                    {`1 日上限 ${formatYen(props.dailyCap.amount)}`}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex min-w-0 flex-col gap-1 rounded-control bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-muted text-xs">今日の残り</span>
                      {props.dailyCap.todayRemaining < 0 ? (
                        <Badge tone="danger">上限超過</Badge>
                      ) : null}
                    </div>
                    <span
                      className={`font-bold text-base tabular-nums wrap-anywhere ${
                        props.dailyCap.todayRemaining < 0 ? "text-danger" : "text-text"
                      }`}
                    >
                      {formatYen(props.dailyCap.todayRemaining)}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 rounded-control bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-muted text-xs">今週の残り</span>
                      {props.dailyCap.weekRemaining < 0 ? (
                        <Badge tone="danger">上限超過</Badge>
                      ) : null}
                    </div>
                    <span
                      className={`font-bold text-base tabular-nums wrap-anywhere ${
                        props.dailyCap.weekRemaining < 0 ? "text-danger" : "text-text"
                      }`}
                    >
                      {formatYen(props.dailyCap.weekRemaining)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {props.categoryLimits.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {props.categoryLimits.map((limit) => (
                  <li key={limit.id} className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        <span className="min-w-0 break-words font-medium text-sm text-text">
                          {limit.name}
                        </span>
                        <span className="text-muted text-xs tabular-nums">
                          {`枠 ${formatYen(limit.limit)}`}
                        </span>
                        {limit.over ? <Badge tone="danger">枠超過</Badge> : null}
                      </div>
                      <span
                        className={`shrink-0 font-bold text-sm tabular-nums ${
                          limit.over ? "text-danger" : "text-text"
                        }`}
                      >
                        {formatYen(limit.remaining)}
                      </span>
                    </div>
                    <ProgressBar
                      value={usagePercent(limit.remaining, limit.limit, limit.over)}
                      label={`${limit.name}の枠の消化割合`}
                      over={limit.over}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        ) : null}

        {/* 第 3 層：決済手段の状況カード */}
        <Card>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex min-w-0 flex-col gap-1 rounded-control bg-surface-subtle p-3">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-muted text-xs">デビット理論残高</span>
                {props.debitBalance < 0 ? <Badge tone="danger">マイナス</Badge> : null}
              </div>
              <span
                className={`font-bold text-base tabular-nums wrap-anywhere ${
                  props.debitBalance < 0 ? "text-danger" : "text-text"
                }`}
              >
                {formatYen(props.debitBalance)}
              </span>
            </div>
            <div className="flex min-w-0 flex-col gap-1 rounded-control bg-surface-subtle p-3">
              <span className="break-words text-muted text-xs">
                {`${props.external.label} 利用累計`}
              </span>
              <span className="font-bold text-base text-text tabular-nums wrap-anywhere">
                {formatYen(props.external.total)}
              </span>
            </div>
          </div>
        </Card>
      </AppShell>

      <Toast
        message={
          props.recorded === null
            ? null
            : `${formatYen(props.recorded.amount)}（${props.recorded.categoryName}）を記録しました`
        }
        onDismiss={props.onDismissRecorded}
      />

      {props.quickRecordSheet}
    </>
  );
};
