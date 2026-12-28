import { z } from "zod";
import {
  boundedAmount,
  nonNegativeAmount,
  nonNegativeInputAmount,
  positiveAmount,
  signedAmount,
} from "./amount";
import { entityId } from "./id";
import { name } from "./text";

/** 総スイープ額の配分（domain-design §3.5）。赤字のときは追加返済と貯金の項目そのものが無い */
export const Allocation = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("surplus"),
    extraRepayment: nonNegativeAmount,
    savings: nonNegativeAmount,
  }),
  z.strictObject({ kind: z.literal("deficit"), shortfall: positiveAmount }),
]);
export type Allocation = z.infer<typeof Allocation>;

/** 振替の種類（要件 §5.3-4、schema §5.4） */
export const TransferKind = z.enum([
  "debit_refill",
  "debit_return",
  "extra_repayment",
  "savings",
  "savings_withdrawal",
]);
export type TransferKind = z.infer<typeof TransferKind>;

/** 振替の種類と金額（要件 §5.3-4、schema §5.4）。0 円の振替は無い */
export const PlannedTransfer = z.discriminatedUnion("kind", [
  /** メイン → デビット */
  z.strictObject({ kind: z.literal("debit_refill"), amount: positiveAmount }),
  /** デビット → メイン（余剰回収） */
  z.strictObject({ kind: z.literal("debit_return"), amount: positiveAmount }),
  /** メイン → 追加返済先 */
  z.strictObject({ kind: z.literal("extra_repayment"), label: name, amount: positiveAmount }),
  /** メイン → 貯金 */
  z.strictObject({ kind: z.literal("savings"), amount: positiveAmount }),
  /** 貯金 → メイン（赤字の補填・貯金からの戻し） */
  z.strictObject({ kind: z.literal("savings_withdrawal"), amount: positiveAmount }),
]);
export type PlannedTransfer = z.infer<typeof PlannedTransfer>;

/** 精算の計算結果の数値部分（完了済み精算でも共有。domain-design §3.5） */
export const SettlementResultValues = z.strictObject({
  netBalance: signedAmount,
  /** 引き落とし済みと数えたうち、写した残高にまだ反映されていない額。netBalance はこれを引いた額 */
  unreflectedCostTotal: nonNegativeAmount,
  chargedCostTotal: nonNegativeAmount,
  previousOutflow: signedAmount,
  expectedNetBalance: signedAmount,
  unrecordedAmount: signedAmount,
  /** 当サイクルの、貯金から出す印を付けた支出の合計 */
  fromSavingsTotal: boundedAmount,
  flowSweep: signedAmount,
  mainRequired: nonNegativeAmount,
  totalSweep: signedAmount,
  debitRefill: signedAmount,
  mainRemaining: signedAmount,
  sweepReduction: signedAmount,
  /** 貯金口座との差し引き（配分の貯金額 − 貯金から出した額、赤字時は −不足額 − 貯金から出した額） */
  savingsNet: signedAmount,
  allocation: Allocation,
});
export type SettlementResultValues = z.infer<typeof SettlementResultValues>;

/** 精算の計算結果（要件 §6 月次精算、domain-design §3.5 の SettlementResult） */
export const SettlementResult = z.strictObject({
  ...SettlementResultValues.shape,
  transfers: z.array(PlannedTransfer),
});
export type SettlementResult = z.infer<typeof SettlementResult>;

/** 前回の精算の、毎月変動の実績（参考値と、低い変動費の確認に使う。要件 §5.3-2） */
export const PreviousActual = z.strictObject({
  recurringCostId: entityId,
  amount: nonNegativeInputAmount,
});
export type PreviousActual = z.infer<typeof PreviousActual>;
