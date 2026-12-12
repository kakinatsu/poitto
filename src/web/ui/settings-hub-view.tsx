// 設定ハブ画面（/settings）の表示部品（要件 §5.4、ui-design §6.8）
import { formatRatioPercent } from "../format/ratio";
import { formatYen } from "../format/yen";
import { Badge } from "./feedback";
import { ChevronRightIcon } from "./icons";
import { AppShell, type NavTab } from "./shell";

export type SweepRuleSummaryView =
  | { readonly kind: "savings_only" }
  | { readonly kind: "fixed"; readonly label: string; readonly amount: number }
  | { readonly kind: "ratio"; readonly label: string; readonly ratioBp: number };

type Props = {
  readonly payday: number;
  readonly variableBudget: number;
  readonly pushEnabled: boolean;
  readonly sweepRule: SweepRuleSummaryView;
  readonly activeCategoryCount: number;
  readonly archivedCategoryCount: number;
  readonly activeRecurringCostCount: number;
  readonly archivedRecurringCostCount: number;
  readonly settlementNotice: boolean;
  readonly onNavigateTab: (tab: NavTab) => void;
  readonly onQuickRecord: () => void;
  readonly onOpenRecurringCosts: () => void;
  readonly onOpenCategories: () => void;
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

export const SettingsHubView = (props: Props) => (
  <AppShell
    title="設定"
    activeTab="settings"
    settlementNotice={props.settlementNotice}
    onNavigate={props.onNavigateTab}
    onQuickRecord={props.onQuickRecord}
  >
    <ul className="flex min-w-0 flex-col gap-2">
      <li>
        <button
          type="button"
          onClick={props.onOpenRecurringCosts}
          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-bold text-sm text-text">定期支出マスタ</span>
            <span className="break-words text-muted text-xs tabular-nums">
              {countSummary(props.activeRecurringCostCount, props.archivedRecurringCostCount)}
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
          onClick={props.onOpenGeneral}
          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-3 rounded-card border border-border-strong bg-surface px-4 py-3 text-left"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-bold text-sm text-text">基本設定・配分ルール</span>
            <span className="break-words text-muted text-xs tabular-nums">
              {`給料日 ${props.payday}日 ・ 月枠 ${formatYen(props.variableBudget)} ・ ${sweepSummary(props.sweepRule)}`}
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
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-sm text-text">通知・PWA 設定</span>
              <Badge tone="neutral">準備中</Badge>
            </div>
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
  </AppShell>
);
