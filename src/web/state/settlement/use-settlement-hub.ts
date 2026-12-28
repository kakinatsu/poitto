// 精算ハブ（/settlements）の状態と振替チェック・直近精算取り消し（要件 §5.3-6・§5.6、ui-design §6.7）
import { useRef, useState } from "react";
import useSWR from "swr";
import { UndoLastSettlementResponse } from "../../../contract/settlement";
import { api } from "../api-client";
import { type CallResult, call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import {
  type CompletedSettlementData,
  type DraftLoadResult,
  loadSettlementDraftSummary,
  loadSettlements,
  patchTransferCheck,
  replaceTransferInList,
  SETTLEMENT_DRAFT_SWR_KEY,
  SETTLEMENTS_SWR_KEY,
  type SettlementsLoadResult,
} from "./settlement-history-api";

export type SettlementHubState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_set_up" }
  | { readonly kind: "unavailable"; readonly message: string }
  | {
      readonly kind: "ready";
      readonly draftStep: number | null;
      readonly settlements: readonly CompletedSettlementData[];
      readonly fromSavingsTotal: number;
      readonly latest: CompletedSettlementData | null;
      readonly hasUncheckedLatestTransfer: boolean;
    };

type Params = {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

const deriveHubState = (
  settlementsResult: SettlementsLoadResult | undefined,
  draftResult: DraftLoadResult | undefined,
): SettlementHubState => {
  if (settlementsResult === undefined || draftResult === undefined) {
    return { kind: "loading" };
  }
  if (settlementsResult.kind === "not_set_up" || draftResult.kind === "not_set_up") {
    return { kind: "not_set_up" };
  }
  if (settlementsResult.kind === "unavailable") {
    return { kind: "unavailable", message: settlementsResult.message };
  }
  if (draftResult.kind === "unavailable") {
    return { kind: "unavailable", message: draftResult.message };
  }
  const latest = settlementsResult.settlements[0] ?? null;
  return {
    kind: "ready",
    draftStep: draftResult.draft?.currentStep ?? null,
    settlements: settlementsResult.settlements,
    fromSavingsTotal: settlementsResult.fromSavingsTotal,
    latest,
    hasUncheckedLatestTransfer:
      latest?.transfers.some((transfer) => transfer.checkedAt === null) ?? false,
  };
};

export const useSettlementHub = ({ onAppStateChanged, onNavigate, onNotSetUp }: Params) => {
  const { data: settlementsResult, mutate: mutateSettlements } = useSWR<SettlementsLoadResult>(
    SETTLEMENTS_SWR_KEY,
    loadSettlements,
  );
  const { data: draftResult, mutate: mutateDraft } = useSWR<DraftLoadResult>(
    SETTLEMENT_DRAFT_SWR_KEY,
    loadSettlementDraftSummary,
  );

  const [checkingTransferId, setCheckingTransferId] = useState<number | null>(null);
  const [undoConfirmOpen, setUndoConfirmOpen] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const onAppStateChangedRef = useRef(onAppStateChanged);
  onAppStateChangedRef.current = onAppStateChanged;
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const clearErrors = () => {
    setBannerError(null);
    setBannerReload(false);
    setUnavailableOverlay(null);
  };

  const handleMutationFailure = (result: Exclude<CallResult<unknown>, { readonly kind: "ok" }>) => {
    const action = classifyFailure(result);
    switch (action.pattern) {
      case "transition":
        if (action.to === "/setup") {
          void onNotSetUpRef.current();
        } else {
          onNavigateRef.current(action.to, true);
        }
        return;
      case "unavailable":
        setUnavailableOverlay(action.message);
        return;
      case "banner":
        setBannerError(action.message);
        setBannerReload(action.reloadRecommended);
        return;
      case "inline":
        setBannerError(action.message);
        setBannerReload(false);
        return;
      case "blocking_list":
      case "confirm":
        setBannerError(failureMessage(result) ?? "");
        setBannerReload(false);
        return;
    }
  };

  const refresh = async () => {
    clearErrors();
    await Promise.all([mutateSettlements(), mutateDraft()]);
  };

  const toggleLatestTransfer = async (
    settlementId: number,
    transferId: number,
    checked: boolean,
  ) => {
    if (checkingTransferId !== null || undoing) {
      return;
    }
    setCheckingTransferId(transferId);
    setBannerError(null);
    setBannerReload(false);
    const result = await patchTransferCheck(settlementId, transferId, checked);
    setCheckingTransferId(null);
    if (result.kind !== "ok") {
      handleMutationFailure(result);
      return;
    }
    await mutateSettlements(
      (current) =>
        current !== undefined && current.kind === "ok"
          ? {
              ...current,
              settlements: replaceTransferInList(current.settlements, settlementId, result.value),
            }
          : current,
      { revalidate: false },
    );
  };

  const openUndoDialog = () => {
    if (undoing || checkingTransferId !== null) {
      return;
    }
    setUndoConfirmOpen(true);
  };

  const cancelUndoDialog = () => {
    if (undoing) {
      return;
    }
    setUndoConfirmOpen(false);
  };

  const confirmUndo = async () => {
    if (undoing || checkingTransferId !== null) {
      return;
    }
    setUndoing(true);
    setBannerError(null);
    setBannerReload(false);
    const result = await call(
      () => api.settlements.latest.undo.$post({ json: {} }),
      UndoLastSettlementResponse,
    );
    if (result.kind !== "ok") {
      setUndoing(false);
      setUndoConfirmOpen(false);
      handleMutationFailure(result);
      return;
    }
    setUndoConfirmOpen(false);
    await mutateDraft(
      { kind: "ok", draft: { currentStep: result.value.currentStep } },
      { revalidate: false },
    );
    await mutateSettlements(
      (current) =>
        current !== undefined && current.kind === "ok"
          ? { ...current, settlements: current.settlements.slice(1) }
          : current,
      { revalidate: false },
    );
    await onAppStateChangedRef.current();
    setUndoing(false);
    onNavigateRef.current("/settlement/wizard");
  };

  return {
    state: deriveHubState(settlementsResult, draftResult),
    checkingTransferId,
    undoConfirmOpen,
    undoing,
    bannerError,
    bannerReload,
    unavailableOverlay,
    refresh,
    toggleLatestTransfer,
    openUndoDialog,
    cancelUndoDialog,
    confirmUndo,
  };
};
