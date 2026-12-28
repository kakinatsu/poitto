import { z } from "zod";
import { boundedAmount, nonNegativeAmount, nonNegativeInputAmount, positiveAmount } from "./amount";
import { Balances } from "./balances";
import { instant, plainMonth } from "./calendar";
import { ConfirmedCostLine } from "./cost-line";
import { entityId, entityIdParam } from "./id";
import { SettlementDraftResponse } from "./settlement-draft";
import { SettlementResultValues } from "./settlement-result";
import { name, optionalText } from "./text";

/** 振替チェックリストの 1 行（schema §5.4）。checkedAt の null は未実行 */
export const SettlementTransfer = z.discriminatedUnion("kind", [
  z.strictObject({
    id: entityId,
    kind: z.literal("debit_refill"),
    amount: positiveAmount,
    checkedAt: instant.nullable(),
  }),
  z.strictObject({
    id: entityId,
    kind: z.literal("debit_return"),
    amount: positiveAmount,
    checkedAt: instant.nullable(),
  }),
  z.strictObject({
    id: entityId,
    kind: z.literal("extra_repayment"),
    label: name,
    amount: positiveAmount,
    checkedAt: instant.nullable(),
  }),
  z.strictObject({
    id: entityId,
    kind: z.literal("savings"),
    amount: positiveAmount,
    checkedAt: instant.nullable(),
  }),
  z.strictObject({
    id: entityId,
    kind: z.literal("savings_withdrawal"),
    amount: positiveAmount,
    checkedAt: instant.nullable(),
  }),
]);
export type SettlementTransfer = z.infer<typeof SettlementTransfer>;

/** 完了した精算（要件 §5.6、domain-design §3.5・§7.7.1・Issue #102 補足） */
export const CompletedSettlement = z.strictObject({
  id: entityId,
  cycleId: entityId,
  startedAt: instant,
  completedAt: instant,
  /** 給料月（下書き開始日の JST 日付と確定時の給料日から算出して保存。1900 年 1 月給料日より前のみ null） */
  payMonth: plainMonth.nullable(),
  input: z.strictObject({
    salary: nonNegativeInputAmount,
    extraIncome: nonNegativeInputAmount,
    extraIncomeMemo: optionalText,
    costLines: z.array(ConfirmedCostLine),
    balances: Balances,
    nextVariableBudget: boundedAmount,
  }),
  result: SettlementResultValues,
  transfers: z.array(SettlementTransfer),
});
export type CompletedSettlement = z.infer<typeof CompletedSettlement>;

/** POST /api/settlement/draft/complete の応答 */
export const CompleteSettlementResponse = CompletedSettlement;
export type CompleteSettlementResponse = z.infer<typeof CompleteSettlementResponse>;

/** GET /api/settlements。新しい順。fromSavingsTotal は使い始めてから（今のサイクルを含む）の累計 */
export const ListSettlementsResponse = z.strictObject({
  settlements: z.array(CompletedSettlement),
  fromSavingsTotal: nonNegativeAmount,
});
export type ListSettlementsResponse = z.infer<typeof ListSettlementsResponse>;

/** POST /api/settlements/latest/undo（要件 §5.3-5）。応答は、下書きに戻った精算 */
export const UndoLastSettlementRequest = z.strictObject({});
export type UndoLastSettlementRequest = z.infer<typeof UndoLastSettlementRequest>;

export const UndoLastSettlementResponse = SettlementDraftResponse;
export type UndoLastSettlementResponse = z.infer<typeof UndoLastSettlementResponse>;

/** PATCH /api/settlements/:id/transfers/:transferId のパス */
export const CheckTransferParams = z.strictObject({
  id: entityIdParam,
  transferId: entityIdParam,
});
export type CheckTransferParams = z.infer<typeof CheckTransferParams>;

/** 振替を実行済みにする（true）か、戻す（false）（要件 §5.3-5・§5.6） */
export const CheckTransferRequest = z.strictObject({ checked: z.boolean() });
export type CheckTransferRequest = z.infer<typeof CheckTransferRequest>;

export const CheckTransferResponse = SettlementTransfer;
export type CheckTransferResponse = z.infer<typeof CheckTransferResponse>;
