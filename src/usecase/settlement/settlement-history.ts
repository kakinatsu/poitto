import { Result } from "better-result";
import type { Id, SettlementId } from "../../domain/ids";
import type { SetupRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";
import type { SettlementDeps } from "./settlement-draft";

export type SettlementHistoryDeps = SettlementDeps & { readonly setup: SetupRepository };

/** 確定済みの精算の履歴（GET /api/settlements）。セットアップ前は NotSetUp（domain-design §7） */
export const listSettlements = (deps: Pick<SettlementHistoryDeps, "settlements" | "setup">) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.settlements.listCompleted());
  });

/** 振替の実行状態の保存（PATCH /api/settlements/:id/transfers/:transferId）。セットアップ前は NotSetUp */
export const checkTransfer = (
  deps: SettlementHistoryDeps,
  id: SettlementId,
  transferId: Id<"Transfer">,
  checked: boolean,
) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(
      await deps.settlements.setTransferCheck(id, transferId, checked ? deps.clock.now() : null),
    );
  });
