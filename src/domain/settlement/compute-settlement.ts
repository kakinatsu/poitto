import { Yen } from "../money/yen";
import { type Allocation, allocate } from "./allocation";
import type { ReadySettlement } from "./ready-settlement";
import { buildTransfers, type Transfer } from "./transfer";

/** 精算の計算結果（domain-design §3.5） */
export type SettlementResult = {
  readonly debitSpent: Yen;
  readonly unrecordedAmount: Yen;
  readonly mainSurplus: Yen;
  readonly variableSurplus: Yen;
  readonly totalSweep: Yen;
  readonly debitRefill: Yen;
  readonly allocation: Allocation;
  readonly transfers: readonly Transfer[];
};

/**
 * 総スイープ額と振替リストを計算する（要件 §6 月次精算・総スイープ額の算出）。
 * 入力は検証済み（ReadySettlement）で、どれも合計の上限以下なので、失敗しない（domain-design §1.2）。
 * 各値は、入力を直接足し引きする式で書く（Yen.linear の項は 7 個まで）。
 */
export const computeSettlement = (input: ReadySettlement): SettlementResult => {
  const {
    salary,
    extraIncome,
    costTotal,
    debitOpeningBalance: opening,
    topUpTotal: topUp,
    debitRecordedTotal: recorded,
    debitActualBalance: actual,
    externalActual: external,
    nextVariableBudget: nextBudget,
  } = input;
  // 総スイープ額 ＝ メイン口座の余り ＋ 変動費の余り（下の 2 つの式を足したもの）
  const totalSweep = Yen.linear(
    [salary, extraIncome, actual],
    [costTotal, nextBudget, external, topUp],
  );
  // デビット口座への来月補充額 ＝ 来月の変動費枠 − デビット精算時実残高
  const debitRefill = Yen.linear([nextBudget], [actual]);
  const allocation = allocate(totalSweep, input.rule);
  return {
    // デビット支払い実績 ＝（デビット開始残高 ＋ 途中補充額合計）− デビット精算時実残高
    debitSpent: Yen.linear([opening, topUp], [actual]),
    // 未記録分 ＝ デビット支払い実績 − デビット払い入力合計（負も許す）
    unrecordedAmount: Yen.linear([opening, topUp], [actual, recorded]),
    // メイン口座の余り ＝（給料 ＋ 臨時収入）− 定期支出・臨時固定費の実績合計 − 来月の変動費枠
    mainSurplus: Yen.linear([salary, extraIncome], [costTotal, nextBudget]),
    // 変動費の余り ＝ デビット精算時実残高 − 外部払い実績 − 途中補充額合計
    variableSurplus: Yen.linear([actual], [external, topUp]),
    totalSweep,
    debitRefill,
    allocation,
    transfers: buildTransfers({ debitRefill, allocation }, input.rule),
  };
};
