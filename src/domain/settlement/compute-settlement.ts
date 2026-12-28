import { Result } from "better-result";
import type { CycleTotal } from "../budget/dashboard";
import { type BoundedYen, Yen, type YenError } from "../money/yen";
import { type Allocation, allocate } from "./allocation";
import { type Balances, netBalance } from "./balances";
import type { ReadySettlement } from "./ready-settlement";
import { buildTransfers, type Transfer } from "./transfer";

/** 精算の計算結果（domain-design §3.5） */
export type SettlementResult = {
  /** 正味残高。写した残高から、まだ反映されていない引き落としを引いた額 */
  readonly netBalance: Yen;
  /** 引き落とし済みと数えたうち、写した残高にまだ反映されていない額 */
  readonly unreflectedCostTotal: Yen;
  /** 期間中に引き落とされた定期支出 */
  readonly chargedCostTotal: Yen;
  /** 前回の外への振替 */
  readonly previousOutflow: Yen;
  /** 見込みの正味残高 */
  readonly expectedNetBalance: Yen;
  /** 記録漏れ */
  readonly unrecordedAmount: Yen;
  /** 当サイクルの、貯金から出す印を付けた支出の合計 */
  readonly fromSavingsTotal: CycleTotal;
  /** 出入りから出したスイープ額 */
  readonly flowSweep: Yen;
  /** メイン口座に必要な額 */
  readonly mainRequired: Yen;
  /** 総スイープ額 */
  readonly totalSweep: Yen;
  /** デビットに移す額 */
  readonly debitRefill: Yen;
  /** 振替のあとメイン口座に残る額 */
  readonly mainRemaining: Yen;
  /** メイン口座に必要な額のために減らした額（flowSweep − totalSweep） */
  readonly sweepReduction: Yen;
  /** 貯金口座との差し引き（配分の貯金額 − 貯金から出した額、赤字時は −不足額 − 貯金から出した額） */
  readonly savingsNet: Yen;
  readonly allocation: Allocation;
  readonly transfers: readonly Transfer[];
};

/**
 * 総スイープ額と振替リストを計算する（要件 §6 月次精算・総スイープ額の算出）。
 * 入力は検証済み（ReadySettlement）で、どれも絶対値が合計の上限以下なので、失敗しない（domain-design §1.2）。
 *
 * Yen.linear は、上限以下の入力を 7 個ずつまでしか受け取らない。結果をさらに足し引きできるのは
 * Yen.combine の 1 段だけである。そこで、後の計算に使う値（正味残高・出入りから出したスイープ額・
 * 総スイープ額）は、入力だけを足し引きする式に展開して書く。
 */
export const computeSettlement = (input: ReadySettlement): SettlementResult => {
  const {
    salary,
    extraIncome,
    costTotal,
    expenseTotal,
    fromSavingsTotal,
    openingNetBalance: opening,
    previousOutflow,
    balances,
    currentVariableBudget: currentBudget,
    nextVariableBudget: nextBudget,
    chargedCostTotal: charged,
    pendingCostTotal: pending,
    annualReserveBalance: reserve,
    unreflectedCostTotal: unreflected,
  } = input;
  const { assets, cardsUnpaid, main, debit } = balances;

  const net = netBalance(balances, unreflected);
  // 見込みの正味残高 ＝ 前回の正味残高 − 前回の外への振替 ＋（給料 ＋ 臨時収入）
  //                    − 期間中に引き落とされた定期支出 − 当サイクルの支出合計
  const expectedNetBalance = Yen.linear(
    [opening, salary, extraIncome],
    [previousOutflow, charged, expenseTotal],
  );
  // 記録漏れ ＝ 見込みの正味残高 − 今回の正味残高
  const unrecordedAmount = Yen.combine([expectedNetBalance], [net]);

  // 出入りから出したスイープ額 ＝（給料 ＋ 臨時収入）− 定期支出・臨時固定費の実績合計 − 来月の変動費の枠
  //                              ＋（当月の変動費の枠 − 変動費の実績合計）
  // 変動費の実績合計 ＝ 当サイクルの支出合計 − 貯金から出した額 ＋ 記録漏れ、
  // 記録漏れ ＝ 見込み − 正味残高 を代入すると、給料・臨時収入・当サイクルの支出合計は打ち消し合い、次の式になる：
  //   正味残高 − 前回の正味残高 ＋ 前回の外への振替 ＋ 期間中に引き落とされた定期支出
  //   − 定期支出・臨時固定費の実績合計 ＋ 当月の変動費の枠 − 来月の変動費の枠 ＋ 貯金から出した額
  // 正味残高は、5 つの場所の合計 − カードの未払い合計 − まだ反映されていない引き落とし に展開する
  const flowSweep = Yen.linear(
    [assets, previousOutflow, charged, currentBudget, fromSavingsTotal],
    [cardsUnpaid, unreflected, opening, costTotal, nextBudget],
  );

  // デビットに移す額 ＝ 来月の変動費の枠 − 写したデビット口座残高
  const debitRefill = Yen.linear([nextBudget], [debit]);
  // メイン口座に必要な額 ＝ 全カードの未払い合計 ＋ まだ反映されていない引き落とし
  //                          ＋ 未引き落としの今月の定期支出 ＋ 年払いの積立残高
  const mainRequired = Yen.linear([cardsUnpaid, unreflected, pending, reserve], []);
  // 写したメイン口座残高 ＋ 貯金から出した額 − デビットに移す額 − メイン口座に必要な額（上の 2 つを展開した式）
  const mainAvailable = Yen.linear(
    [main, debit, fromSavingsTotal],
    [nextBudget, cardsUnpaid, unreflected, pending, reserve],
  );
  // 総スイープ額 ＝ min(出入りから出したスイープ額, メイン口座残高 ＋ 貯金から出した額 − デビットに移す額 − メイン口座に必要な額)
  const totalSweep = Yen.min(flowSweep, mainAvailable);

  const allocation = allocate(totalSweep, input.rule);
  const { savingsNet, extraRepayment } =
    allocation.kind === "surplus"
      ? {
          savingsNet: Yen.subNonNegative(allocation.savings, fromSavingsTotal),
          extraRepayment: allocation.extraRepayment,
        }
      : {
          savingsNet: Yen.combine([totalSweep], [fromSavingsTotal]),
          extraRepayment: Yen.zero,
        };
  return {
    netBalance: net,
    unreflectedCostTotal: unreflected,
    chargedCostTotal: charged,
    previousOutflow,
    expectedNetBalance,
    unrecordedAmount,
    fromSavingsTotal,
    flowSweep,
    mainRequired,
    totalSweep,
    debitRefill,
    // 振替のあとメイン口座に残る額 ＝ 写したメイン口座残高 ＋ 貯金から出した額 − デビットに移す額 − 総スイープ額
    mainRemaining: Yen.combine([main, fromSavingsTotal], [debitRefill, totalSweep]),
    sweepReduction: Yen.combine([flowSweep], [totalSweep]),
    savingsNet,
    allocation,
    transfers: buildTransfers({ debitRefill, extraRepayment, savingsNet }, input.rule),
  };
};

/**
 * 完了した精算の保存列から、DB に保存しない表示項目を求め直す（domain-design §3.5）。
 */
export const restoreDerivedTotals = (saved: {
  readonly balances: Balances;
  readonly netBalance: Yen;
  readonly flowSweep: Yen;
  readonly debitRefill: Yen;
  readonly totalSweep: Yen;
  readonly fromSavingsTotal: BoundedYen;
  readonly allocation: Allocation;
}): Result<
  {
    readonly unreflectedCostTotal: Yen;
    readonly mainRemaining: Yen;
    readonly sweepReduction: Yen;
    readonly savingsNet: Yen;
  },
  YenError
> =>
  Result.gen(function* () {
    const { main } = saved.balances;
    // 正味残高の式を、まだ反映されていない引き落としについて解く
    const unreflectedCostTotal = yield* Yen.sub(
      netBalance(saved.balances, Yen.zero),
      saved.netBalance,
    );
    const afterSavings = Yen.linear([main, saved.fromSavingsTotal], []);
    const afterRefill = yield* Yen.sub(afterSavings, saved.debitRefill);
    const mainRemaining = yield* Yen.sub(afterRefill, saved.totalSweep);
    const sweepReduction = yield* Yen.sub(saved.flowSweep, saved.totalSweep);
    const savingsNet =
      saved.allocation.kind === "surplus"
        ? Yen.subNonNegative(saved.allocation.savings, saved.fromSavingsTotal)
        : yield* Yen.sub(saved.totalSweep, saved.fromSavingsTotal);
    return Result.ok({ unreflectedCostTotal, mainRemaining, sweepReduction, savingsNet });
  });
