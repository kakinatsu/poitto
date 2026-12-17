// 精算詳細画面のつなぎ（/settlements/:id、coding-guide §2.5 screens）
import { useEffect, useRef } from "react";
import type { CompletedSettlementData } from "../state/settlement/settlement-history-api";
import { useSettlementDetail } from "../state/settlement/use-settlement-detail";
import { EmptyState } from "../ui/feedback";
import { SettlementDetailView, type SettlementDetailViewData } from "../ui/settlement-detail-view";
import { FocusShell } from "../ui/shell";
import { LoadingView, UnavailableView } from "../ui/status-view";

type Props = {
  readonly settlementId: number;
  readonly externalLabel: string;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

const toDetailData = (settlement: CompletedSettlementData): SettlementDetailViewData => ({
  id: settlement.id,
  cycleId: settlement.cycleId,
  completedAt: settlement.completedAt,
  input: {
    salary: settlement.input.salary,
    extraIncome: settlement.input.extraIncome,
    extraIncomeMemo: settlement.input.extraIncomeMemo,
    costLines: settlement.input.costLines,
    debitActualBalance: settlement.input.balances.debit,
    externalRecordedTotal: 0,
    externalActual: 0,
    nextVariableBudget: settlement.input.nextVariableBudget,
  },
  result: {
    debitSpent: 0,
    unrecordedAmount: settlement.result.unrecordedAmount,
    mainSurplus: settlement.result.flowSweep,
    variableSurplus: 0,
    totalSweep: settlement.result.totalSweep,
    debitRefill: settlement.result.debitRefill,
    allocation: settlement.result.allocation,
  },
  transfers: settlement.transfers,
});

export const SettlementDetailScreen = ({
  settlementId,
  externalLabel,
  onNavigate,
  onNotSetUp,
}: Props) => {
  const detail = useSettlementDetail({ settlementId, onNavigate, onNotSetUp });
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  useEffect(() => {
    if (detail.state.kind === "not_set_up") {
      void onNotSetUpRef.current();
    }
  }, [detail.state.kind]);

  if (detail.unavailableOverlay !== null) {
    return (
      <UnavailableView message={detail.unavailableOverlay} onRetry={() => void detail.refresh()} />
    );
  }

  switch (detail.state.kind) {
    case "loading":
    case "not_set_up":
      return <LoadingView message="精算の詳細を読み込んでいます…" />;
    case "unavailable":
      return (
        <UnavailableView message={detail.state.message} onRetry={() => void detail.refresh()} />
      );
    case "not_found":
      return (
        <FocusShell
          title="精算が見つかりません"
          backLabel="精算"
          onBack={() => onNavigate("/settlements")}
        >
          <EmptyState
            title="指定された精算が見つかりません"
            description="取り消されたか、存在しない精算 ID です。"
            action={{ label: "精算一覧へ戻る", onClick: () => onNavigate("/settlements") }}
          />
        </FocusShell>
      );
    case "ready":
      return (
        <SettlementDetailView
          settlement={toDetailData(detail.state.settlement)}
          externalLabel={externalLabel}
          checkingTransferId={detail.checkingTransferId}
          bannerError={detail.bannerError}
          bannerReload={detail.bannerReload}
          onToggleTransfer={(transferId, checked) =>
            void detail.toggleTransfer(transferId, checked)
          }
          onBack={() => onNavigate("/settlements")}
          onReload={() => void detail.refresh()}
        />
      );
  }
};
