import { Result } from "better-result";
import type { CycleId, SettlementId } from "../ids";

/** 取り消す精算（domain-design §3.5 の CompletedSettlement のうち、判定に使う部分） */
export type UndoTarget = {
  readonly id: SettlementId;
  readonly cycleId: CycleId;
};

/** 取り消しの手順。db はこの内容で、空の新サイクルを消し、精算を下書きに戻す（要件 §5.3-6） */
export type UndoPlan = {
  readonly settlementId: SettlementId;
  readonly reopenCycleId: CycleId;
};

export type UndoError = { readonly type: "NotLatest" } | { readonly type: "NextCycleNotEmpty" };

/**
 * 直近の精算を取り消せるか（要件 §5.3-6）。
 * 直近の確定済み精算で、かつ次のサイクルに支出・途中補充が 1 件も無いときだけ取り消せる。
 */
export const planUndo = (
  target: UndoTarget,
  latest: SettlementId,
  nextCycle: { readonly expenseCount: number; readonly topUpCount: number },
): Result<UndoPlan, UndoError> => {
  if (target.id !== latest) {
    return Result.err({ type: "NotLatest" });
  }
  if (nextCycle.expenseCount > 0 || nextCycle.topUpCount > 0) {
    return Result.err({ type: "NextCycleNotEmpty" });
  }
  return Result.ok({ settlementId: target.id, reopenCycleId: target.cycleId });
};
