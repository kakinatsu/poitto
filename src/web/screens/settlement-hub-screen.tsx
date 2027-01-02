// 精算ハブ＆履歴一覧画面のつなぎ（/settlements、coding-guide §2.5 screens）
import { useEffect, useRef } from "react";
import type { CompletedSettlementData } from "../state/settlement/settlement-history-api";
import { useSettlementHub } from "../state/settlement/use-settlement-hub";
import { type SettlementHubHistoryItem, SettlementHubView } from "../ui/settlement-hub-view";
import type { NavTab } from "../ui/shell";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly settlementTargetDate: string;
  readonly settlementDue: boolean;
  readonly onQuickRecord: () => void;
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

const pathForTab = (tab: NavTab): string => {
  switch (tab) {
    case "home":
      return "/";
    case "records":
      return "/records";
    case "settlements":
      return "/settlements";
    case "settings":
      return "/settings";
  }
};

const toHistoryItem = (settlement: CompletedSettlementData): SettlementHubHistoryItem => ({
  id: settlement.id,
  cycleId: settlement.cycleId,
  completedAt: settlement.completedAt,
  payMonth: settlement.payMonth,
  unrecordedAmount: settlement.result.unrecordedAmount,
  budgetLeftoverTotal: settlement.budgetLeftover.total,
  totalSweep: settlement.result.totalSweep,
  allocationKind: settlement.result.allocation.kind,
  transfers: settlement.transfers,
});

export const SettlementHubScreen = ({
  settlementTargetDate,
  settlementDue,
  onQuickRecord,
  onAppStateChanged,
  onNavigate,
  onNotSetUp,
}: Props) => {
  const hub = useSettlementHub({ onAppStateChanged, onNavigate, onNotSetUp });
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  useEffect(() => {
    if (hub.state.kind === "not_set_up") {
      void onNotSetUpRef.current();
    }
  }, [hub.state.kind]);

  if (hub.unavailableOverlay !== null) {
    return <UnavailableView message={hub.unavailableOverlay} onRetry={() => void hub.refresh()} />;
  }

  switch (hub.state.kind) {
    case "loading":
    case "not_set_up":
      return <LoadingView message="精算履歴を読み込んでいます…" />;
    case "unavailable":
      return <UnavailableView message={hub.state.message} onRetry={() => void hub.refresh()} />;
    case "ready": {
      const history = hub.state.settlements.map(toHistoryItem);
      const latest = history[0] ?? null;
      return (
        <SettlementHubView
          settlementTargetDate={settlementTargetDate}
          settlementDue={settlementDue}
          settlementNotice={settlementDue || hub.state.hasUncheckedLatestTransfer}
          draftStep={hub.state.draftStep}
          fromSavingsTotal={hub.state.fromSavingsTotal}
          latest={latest}
          history={history}
          checkingTransferId={hub.checkingTransferId}
          undoing={hub.undoing}
          undoConfirmOpen={hub.undoConfirmOpen}
          bannerError={hub.bannerError}
          bannerReload={hub.bannerReload}
          onNavigateTab={(tab) => onNavigate(pathForTab(tab))}
          onQuickRecord={onQuickRecord}
          onStartOrResumeWizard={() => onNavigate("/settlement/wizard")}
          onOpenDetail={(settlementId) => onNavigate(`/settlements/${settlementId}`)}
          onToggleLatestTransfer={(settlementId, transferId, checked) =>
            void hub.toggleLatestTransfer(settlementId, transferId, checked)
          }
          onOpenUndo={hub.openUndoDialog}
          onConfirmUndo={() => void hub.confirmUndo()}
          onCancelUndo={hub.cancelUndoDialog}
          onReload={() => void hub.refresh()}
        />
      );
    }
  }
};
