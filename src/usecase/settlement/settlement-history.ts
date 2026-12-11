import type { Id, SettlementId } from "../../domain/ids";
import type { SettlementDeps } from "./settlement-draft";

export const listSettlements = (deps: Pick<SettlementDeps, "settlements">) =>
  deps.settlements.listCompleted();
export const checkTransfer = (
  deps: SettlementDeps,
  id: SettlementId,
  transferId: Id<"Transfer">,
  checked: boolean,
) => deps.settlements.setTransferCheck(id, transferId, checked ? deps.clock.now() : null);
