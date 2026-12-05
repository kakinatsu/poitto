import { Result } from "better-result";
import { Yen, type YenError } from "../money/yen";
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
 * 入力の欠けや古さは検証済み（ReadySettlement）。失敗するのは、途中の値が安全な整数の範囲を
 * 超えるときだけ（domain-design §1.2）。
 */
export const computeSettlement = (input: ReadySettlement): Result<SettlementResult, YenError> =>
  Result.gen(function* () {
    // デビット支払い実績 ＝（デビット開始残高 ＋ 途中補充額合計）− デビット精算時実残高
    const debitStart = yield* Yen.add(input.debitOpeningBalance, input.topUpTotal);
    const debitSpent = yield* Yen.sub(debitStart, input.debitActualBalance);
    // 未記録分 ＝ デビット支払い実績 − デビット払い入力合計（負も許す）
    const unrecordedAmount = yield* Yen.sub(debitSpent, input.debitRecordedTotal);
    // メイン口座の余り ＝（給料 ＋ 臨時収入）− 定期支出・臨時固定費の実績合計 − 来月の変動費枠
    const income = yield* Yen.add(input.salary, input.extraIncome);
    const afterCosts = yield* Yen.sub(income, input.costTotal);
    const mainSurplus = yield* Yen.sub(afterCosts, input.nextVariableBudget);
    // 変動費の余り ＝ デビット精算時実残高 − 外部払い実績 − 途中補充額合計
    const afterExternal = yield* Yen.sub(input.debitActualBalance, input.externalActual);
    const variableSurplus = yield* Yen.sub(afterExternal, input.topUpTotal);
    // 総スイープ額 ＝ メイン口座の余り ＋ 変動費の余り
    const totalSweep = yield* Yen.add(mainSurplus, variableSurplus);
    // デビット口座への来月補充額 ＝ 来月の変動費枠 − デビット精算時実残高
    const debitRefill = yield* Yen.sub(input.nextVariableBudget, input.debitActualBalance);
    const allocation = allocate(totalSweep, input.rule);

    return Result.ok({
      debitSpent,
      unrecordedAmount,
      mainSurplus,
      variableSurplus,
      totalSweep,
      debitRefill,
      allocation,
      transfers: buildTransfers({ debitRefill, allocation }, input.rule),
    });
  });
