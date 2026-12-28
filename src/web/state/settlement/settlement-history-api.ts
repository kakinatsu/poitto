// 精算ハブ・精算詳細が使う API 呼び出しと SWR キャッシュ操作（coding-guide §2.5 state）
import {
  CheckTransferResponse,
  type CompletedSettlement,
  ListSettlementsResponse,
  type SettlementTransfer,
} from "../../../contract/settlement";
import { GetSettlementDraftResponse } from "../../../contract/settlement-draft";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

export const SETTLEMENTS_SWR_KEY = "settlements";
export const SETTLEMENT_DRAFT_SWR_KEY = "settlement-draft";

/** screens が contract を直接 import しないための再公開型（coding-guide §2.5） */
export type CompletedSettlementData = CompletedSettlement;
export type SettlementTransferData = SettlementTransfer;

export type SettlementDraftSummary = {
  readonly currentStep: number;
};

export type SettlementsLoadResult =
  | {
      readonly kind: "ok";
      readonly settlements: readonly CompletedSettlementData[];
      readonly fromSavingsTotal: number;
    }
  | { readonly kind: "not_set_up" }
  | { readonly kind: "unavailable"; readonly message: string };

export type DraftLoadResult =
  | { readonly kind: "ok"; readonly draft: SettlementDraftSummary | null }
  | { readonly kind: "not_set_up" }
  | { readonly kind: "unavailable"; readonly message: string };

export const loadSettlements = async (): Promise<SettlementsLoadResult> => {
  const result = await call(() => api.settlements.$get(), ListSettlementsResponse);
  if (result.kind === "failed" && result.error.type === "NotSetUp") {
    return { kind: "not_set_up" };
  }
  if (result.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(result) ?? "" };
  }
  return {
    kind: "ok",
    settlements: result.value.settlements,
    fromSavingsTotal: result.value.fromSavingsTotal,
  };
};

export const loadSettlementDraftSummary = async (): Promise<DraftLoadResult> => {
  const result = await call(() => api.settlement.draft.$get(), GetSettlementDraftResponse);
  if (
    result.kind === "failed" &&
    result.error.type === "NotFound" &&
    result.error.resource === "settlement_draft"
  ) {
    return { kind: "ok", draft: null };
  }
  if (result.kind === "failed" && result.error.type === "NotSetUp") {
    return { kind: "not_set_up" };
  }
  if (result.kind !== "ok") {
    return { kind: "unavailable", message: failureMessage(result) ?? "" };
  }
  return { kind: "ok", draft: { currentStep: result.value.currentStep } };
};

export const patchTransferCheck = (settlementId: number, transferId: number, checked: boolean) =>
  call(
    () =>
      api.settlements[":id"].transfers[":transferId"].$patch({
        param: { id: String(settlementId), transferId: String(transferId) },
        json: { checked },
      }),
    CheckTransferResponse,
  );

export const replaceTransferInList = (
  settlements: readonly CompletedSettlementData[],
  settlementId: number,
  updated: SettlementTransferData,
): readonly CompletedSettlementData[] =>
  settlements.map((entry) =>
    entry.id === settlementId
      ? {
          ...entry,
          transfers: entry.transfers.map((transfer) =>
            transfer.id === updated.id ? updated : transfer,
          ),
        }
      : entry,
  );
