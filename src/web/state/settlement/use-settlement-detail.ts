// 精算詳細（/settlements/:id）の状態と振替チェック（要件 §5.6、ui-design §6.7）
import { useRef, useState } from "react";
import useSWR from "swr";
import type { CallResult } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import {
  type CompletedSettlementData,
  loadSettlements,
  patchTransferCheck,
  replaceTransferInList,
  SETTLEMENTS_SWR_KEY,
  type SettlementsLoadResult,
} from "./settlement-history-api";

export type SettlementDetailState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_set_up" }
  | { readonly kind: "unavailable"; readonly message: string }
  | { readonly kind: "not_found" }
  | { readonly kind: "ready"; readonly settlement: CompletedSettlementData };

type Params = {
  readonly settlementId: number;
  readonly onNavigate: (to: string, replace?: boolean) => void;
  readonly onNotSetUp: () => Promise<void>;
};

const deriveDetailState = (
  settlementsResult: SettlementsLoadResult | undefined,
  settlementId: number,
): SettlementDetailState => {
  if (settlementsResult === undefined) {
    return { kind: "loading" };
  }
  switch (settlementsResult.kind) {
    case "not_set_up":
      return { kind: "not_set_up" };
    case "unavailable":
      return { kind: "unavailable", message: settlementsResult.message };
    case "ok": {
      const found = settlementsResult.settlements.find((item) => item.id === settlementId);
      return found === undefined ? { kind: "not_found" } : { kind: "ready", settlement: found };
    }
  }
};

export const useSettlementDetail = ({ settlementId, onNavigate, onNotSetUp }: Params) => {
  const { data: settlementsResult, mutate: mutateSettlements } = useSWR<SettlementsLoadResult>(
    SETTLEMENTS_SWR_KEY,
    loadSettlements,
  );

  const [checkingTransferId, setCheckingTransferId] = useState<number | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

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
    await mutateSettlements();
  };

  const toggleTransfer = async (transferId: number, checked: boolean) => {
    if (checkingTransferId !== null) {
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
              kind: "ok",
              settlements: replaceTransferInList(current.settlements, settlementId, result.value),
            }
          : current,
      { revalidate: false },
    );
  };

  return {
    state: deriveDetailState(settlementsResult, settlementId),
    checkingTransferId,
    bannerError,
    bannerReload,
    unavailableOverlay,
    refresh,
    toggleTransfer,
  };
};
