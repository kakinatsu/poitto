import { Yen } from "../money/yen";
import {
  annualReserveBalance,
  chargedCostTotal,
  pendingCostTotal,
} from "../recurring-cost/cost-schedule";
import { type Allocation, allocate } from "./allocation";
import { cardUnpaidTotal, expectedNetBalance, netBalance, unrecordedAmount } from "./balances";
import type { ReadySettlement } from "./net-ready-settlement";
import { buildTransfers, type Transfer } from "./transfer";

/** 精算の計算結果（domain-design §3.5） */
export type SettlementResult = {
  readonly netBalance: Yen;
  readonly chargedCostTotal: Yen;
  readonly previousOutflow: Yen;
  readonly expectedNetBalance: Yen;
  readonly unrecordedAmount: Yen;
  readonly flowSweep: Yen;
  readonly mainRequired: Yen;
  readonly totalSweep: Yen;
  readonly debitRefill: Yen;
  readonly mainRemaining: Yen;
  readonly sweepReduction: Yen;
  readonly allocation: Allocation;
  readonly transfers: readonly Transfer[];
};

/**
 * 正味残高から総スイープ額と振替リストを計算する（要件 §6 月次精算・総スイープ額の算出、domain-design §3.5）。
 * 入力は検証済み（ReadySettlement）で、どれも安全な範囲に収まるため失敗しない（domain-design §1.2）。
 */
export const computeSettlement = (input: ReadySettlement): SettlementResult => {
  const actualNet = netBalance(input.balances);
  const chargedTotal = chargedCostTotal(input.costLines, input.charged);
  const expectedNet = expectedNetBalance({
    openingNetBalance: input.openingNetBalance,
    previousOutflow: input.previousOutflow,
    salary: input.salary,
    extraIncome: input.extraIncome,
    chargedCostTotal: chargedTotal,
    expenseTotal: input.expenseTotal,
  });
  const unrecorded = unrecordedAmount(expectedNet, actualNet);
  // 出入りから出したスイープ額 ＝（給料 ＋ 臨時収入）− 定期支出実績 − 来月枠 ＋（当月枠 −（支出合計 ＋ 記録漏れ））
  const flowSweep = Yen.linear(
    [input.salary, input.extraIncome, input.currentVariableBudget],
    [input.costTotal, input.nextVariableBudget, input.expenseTotal, unrecorded],
  );
  // デビットに移す額 ＝ 来月の変動費の枠 − 写したデビット口座残高
  const debitRefill = Yen.linear([input.nextVariableBudget], [input.balances.debit]);
  const pendingTotal = pendingCostTotal(input.costLines, input.pending);
  const reserveTotal = annualReserveBalance(input.costLines, input.reserveHistory, input.settledOn);
  // メイン口座に必要な額 ＝ 全カードの未払い合計 ＋ まだ引き落とされていない今月の定期支出 ＋ 年払いの積立残高
  const mainRequired = Yen.sumCalc([cardUnpaidTotal(input.balances), pendingTotal, reserveTotal]);
  const mainAvailable = Yen.linear([input.balances.main], [debitRefill, mainRequired]);
  const totalSweep = Yen.min(flowSweep, mainAvailable);
  const sweepReduction = Yen.linear([flowSweep], [totalSweep]);
  const mainRemaining = Yen.linear([input.balances.main], [debitRefill, totalSweep]);
  const allocation = allocate(totalSweep, input.rule);
  return {
    netBalance: actualNet,
    chargedCostTotal: chargedTotal,
    previousOutflow: input.previousOutflow,
    expectedNetBalance: expectedNet,
    unrecordedAmount: unrecorded,
    flowSweep,
    mainRequired,
    totalSweep,
    debitRefill,
    mainRemaining,
    sweepReduction,
    allocation,
    transfers: buildTransfers({ debitRefill, allocation }, input.rule),
  };
};
