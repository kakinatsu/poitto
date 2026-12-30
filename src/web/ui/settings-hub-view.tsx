// 設定ハブ画面（/settings）の表示部品（要件 §5.4、ui-design §6.8、Issue #192）
import { formatRatioPercent } from "../format/ratio";
import { formatYen } from "../format/yen";
import { ChevronRightIcon } from "./icons";
import { AppShell, type NavTab } from "./shell";

export type SweepRuleSummaryView =
  | { readonly kind: "savings_only" }
  | { readonly kind: "fixed"; readonly label: string; readonly amount: number }
  | { readonly kind: "ratio"; readonly label: string; readonly ratioBp: number };

type Props = {
  readonly payday: number;
  readonly pushEnabled: boolean;
  readonly sweepRule: SweepRuleSummaryView;
  readonly planSurplus: number;
  readonly activeCategoryCount: number;
  readonly archivedCategoryCount: number;
  readonly activeCardCount: number;
  readonly archivedCardCount: number;
  readonly settlementNotice: boolean;
  readonly onNavigateTab: (tab: NavTab) => void;
  readonly onQuickRecord: () => void;
  readonly onOpenPlan: () => void;
  readonly onOpenCategories: () => void;
  readonly onOpenCards: () => void;
  readonly onOpenGeneral: () => void;
  readonly onOpenNotifications: () => void;
};

const sweepSummary = (rule: SweepRuleSummaryView): string => {
  switch (rule.kind) {
    case "savings_only":
      return "全額貯金";
    case "fixed":
      return `${rule.label} ${formatYen(rule.amount)}＋貯金`;
    case "ratio":
      return `${rule.label} ${formatRatioPercent(rule.ratioBp)}＋貯金`;
  }
};

const countSummary = (active: number, archived: number): string =>
  archived > 0 ? `使用中 ${active} 件・アーカイブ ${archived} 件` : `使用中 ${active} 件`;

const cardCountSummary = (active: number, archived: number): string =>
  archived > 0 ? `使用中 ${active} 枚・アーカイブ ${archived} 枚` : `使用中 ${active} 枚`;

export const SettingsHubView = (props: Props) => {
  const isDeficit = props.planSurplus < 0;
  const planAmount = isDeficit ? formatYen(-props.planSurplus) : formatYen(props.planSurplus);
  const planLabel = isDeficit ? "予算どおりだと足りない額" : "予算どおりなら余る額";

  return (
    <AppShell
      title="設定"
      activeTab="settings"
      settlementNotice={props.settlementNotice}
      onNavigate={props.onNavigateTab}
      onQuickRecord={props.onQuickRecord}
    >
      <section className="flex min-w-0 flex-col gap-2">
        <h2 className="px-1 font-bold text-muted text-xs">お金の計画</h2>
        <button
          type="button"
          onClick={props.onOpenPlan}
          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3.5 text-left"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-bold text-sm text-text">1か月の計画</span>
            <span className="text-muted text-xs">{planLabel}</span>
            <span
              className={`font-bold text-xl tabular-nums wrap-anywhere ${
                isDeficit ? "text-danger" : "text-text"
              }`}
            >
              {planAmount}
            </span>
          </div>
          <span className="shrink-0 text-muted">
            <ChevronRightIcon size="sm" />
          </span>
        </button>
      </section>

      <section className="flex min-w-0 flex-col gap-2">
        <h2 className="px-1 font-bold text-muted text-xs">アプリの設定</h2>
        <ul className="flex min-w-0 flex-col gap-2">
          <li>
            <button
              type="button"
              onClick={props.onOpenCategories}
              className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-sm text-text">カテゴリ管理</span>
                <span className="break-words text-muted text-xs tabular-nums">
                  {countSummary(props.activeCategoryCount, props.archivedCategoryCount)}
                </span>
              </div>
              <span className="shrink-0 text-muted">
                <ChevronRightIcon size="sm" />
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={props.onOpenCards}
              className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-sm text-text">カード</span>
                <span className="break-words text-muted text-xs tabular-nums">
                  {cardCountSummary(props.activeCardCount, props.archivedCardCount)}
                </span>
              </div>
              <span className="shrink-0 text-muted">
                <ChevronRightIcon size="sm" />
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={props.onOpenGeneral}
              className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-sm text-text">基本設定・配分ルール</span>
                <span className="break-words text-muted text-xs tabular-nums">
                  {`給料日 ${props.payday}日 ・ ${sweepSummary(props.sweepRule)}`}
                </span>
              </div>
              <span className="shrink-0 text-muted">
                <ChevronRightIcon size="sm" />
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              onClick={props.onOpenNotifications}
              className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-bold text-sm text-text">通知・PWA 設定</span>
                <span className="break-words text-muted text-xs">
                  {props.pushEnabled ? "通知 オン" : "通知 オフ"}
                </span>
              </div>
              <span className="shrink-0 text-muted">
                <ChevronRightIcon size="sm" />
              </span>
            </button>
          </li>
        </ul>
      </section>
    </AppShell>
  );
};
