// ホーム（ダッシュボード `/`、ui-design §6.2）：精算時期バナー・予算の枠ごとのカード・精算目安
import type { ReactNode } from "react";
import { formatShortDate } from "../format/date";
import { formatSignedYen, formatYen } from "../format/yen";
import { Badge, Banner, ProgressBar } from "./feedback";
import { Card } from "./parts";
import { AppShell, type NavTab } from "./shell";

export type DashboardBoxView =
  | {
      readonly kind: "weekday";
      readonly budgetBoxId: number;
      readonly name: string;
      readonly dailyAmount: number;
      readonly cycleAmount: number;
      readonly today:
        | { readonly kind: "weekday"; readonly remaining: number }
        | { readonly kind: "not_weekday" };
      readonly carriedOver: number;
    }
  | {
      readonly kind: "period";
      readonly budgetBoxId: number;
      readonly name: string;
      readonly cycleAmount: number;
      readonly weekAllowance: number;
      readonly weekAllowanceChange: number | null;
      readonly weekRemaining: number;
      readonly cycleRemaining: number;
      readonly overflowReceived: number;
      readonly dailyGuide: number | null;
    };

type Props = {
  readonly cycleStartedOn: string;
  readonly settlementTargetDate: string;
  readonly boxes: readonly DashboardBoxView[];
  readonly fromSavingsTotal: number;
  readonly settlementDue: boolean;
  readonly onNavigateTab: (tab: NavTab) => void;
  readonly onOpenQuickRecord: () => void;
  readonly onOpenSettlement: () => void;
  readonly quickRecordSheet: ReactNode;
};

// 予算の枠プログレスバーの描画幅補助のみ（0〜100% クランプ。消費額の金額計算・表示は行わない：ui-design §7.2）
const usagePercent = (cycleRemaining: number, cycleAmount: number): number =>
  cycleAmount <= 0
    ? cycleRemaining < 0
      ? 100
      : 0
    : ((cycleAmount - cycleRemaining) / cycleAmount) * 100;

const renderCycleSection = (name: string, cycleRemaining: number, cycleAmount: number) => {
  const cycleOver = cycleRemaining < 0;
  return (
    <div className="flex min-w-0 flex-col gap-1.5 border-t border-border pt-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="text-muted text-xs">サイクルの残り</span>
          {cycleOver ? <Badge tone="danger">超過</Badge> : null}
        </div>
        <span
          className={`shrink-0 font-bold text-sm tabular-nums wrap-anywhere ${
            cycleOver ? "text-danger" : "text-text"
          }`}
        >
          {formatYen(cycleRemaining)}
        </span>
      </div>
      <ProgressBar
        value={usagePercent(cycleRemaining, cycleAmount)}
        label={`${name}のサイクルの消化割合`}
        over={cycleOver}
      />
    </div>
  );
};

const renderAmountRow = (label: string, amount: number) => (
  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
    <span className="text-muted text-xs">{label}</span>
    <span className="shrink-0 font-bold text-sm text-text tabular-nums wrap-anywhere">
      {formatYen(amount)}
    </span>
  </div>
);

// 増減がない週と、目安日を過ぎて枠を割り振らない週は出さない
const renderAllowanceChange = (change: number | null) =>
  change === null || change === 0 ? null : (
    <p className="text-muted text-xs tabular-nums wrap-anywhere">
      {`${change > 0 ? "先週までの余りから" : "先週までの超過から"} ${formatSignedYen(change)}`}
    </p>
  );

const weekdayBoxNames = (boxes: readonly DashboardBoxView[]): string =>
  boxes
    .filter((box) => box.kind === "weekday")
    .map((box) => box.name)
    .join("・");

const renderBoxCard = (box: DashboardBoxView, weekdayNames: string) => {
  switch (box.kind) {
    case "weekday":
      return (
        <Card key={box.budgetBoxId}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 break-words font-bold text-base text-text">{box.name}</h2>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-muted text-xs">今日の残り</span>
            {box.today.kind === "weekday" ? (
              <p className="font-bold text-hero text-text tabular-nums wrap-anywhere">
                {formatYen(box.today.remaining)}
              </p>
            ) : (
              <p className="font-bold text-xl text-muted">今日は対象外</p>
            )}
          </div>
          <div className="border-t border-border pt-3">
            {renderAmountRow("貯めた分", box.carriedOver)}
          </div>
        </Card>
      );
    case "period": {
      const weekOver = box.weekRemaining < 0;
      return (
        <Card key={box.budgetBoxId}>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 className="min-w-0 break-words font-bold text-base text-text">{box.name}</h2>
            {weekOver ? <Badge tone="danger">超過</Badge> : null}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-muted text-xs">今週の残り</span>
            <p
              className={`font-bold text-hero tabular-nums wrap-anywhere ${
                weekOver ? "text-danger" : "text-text"
              }`}
            >
              {formatYen(box.weekRemaining)}
            </p>
            <p className="text-muted text-xs tabular-nums wrap-anywhere">
              {`今週の枠 ${formatYen(box.weekAllowance)}`}
            </p>
            {renderAllowanceChange(box.weekAllowanceChange)}
          </div>
          {renderCycleSection(box.name, box.cycleRemaining, box.cycleAmount)}
          {box.dailyGuide === null ? null : renderAmountRow("1日の目安", box.dailyGuide)}
          {box.overflowReceived === 0
            ? null
            : renderAmountRow(`${weekdayNames}の超過`, -box.overflowReceived)}
        </Card>
      );
    }
  }
};

export const DashboardView = (props: Props) => {
  const shortTarget = formatShortDate(props.settlementTargetDate);

  return (
    <>
      <AppShell
        title="ホーム"
        topTrailing={<Badge tone="neutral">{`${formatShortDate(props.cycleStartedOn)}〜`}</Badge>}
        activeTab="home"
        settlementNotice={props.settlementDue}
        onNavigate={props.onNavigateTab}
        onQuickRecord={props.onOpenQuickRecord}
      >
        {props.settlementDue ? (
          <Banner
            tone="warning"
            message={`精算時期です（目安 ${shortTarget}）`}
            action={{ label: "精算へ →", onClick: props.onOpenSettlement }}
          />
        ) : null}

        {props.boxes.map((box) => renderBoxCard(box, weekdayBoxNames(props.boxes)))}

        {props.fromSavingsTotal > 0 ? (
          <Card variant="subtle">
            {renderAmountRow("貯金から出した額（今月）", props.fromSavingsTotal)}
          </Card>
        ) : null}

        <p className="text-muted text-sm tabular-nums">{`精算目安：${shortTarget}`}</p>
      </AppShell>

      {props.quickRecordSheet}
    </>
  );
};
