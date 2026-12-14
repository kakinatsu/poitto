import type { CycleId } from "../ids";
import type { BoundedYen } from "../money/yen";
import type { CostLine } from "../recurring-cost/charged-cost";
import type { Balances } from "./balances";

/** ウィザードのステップ（要件 §5.3） */
export type WizardStep = 1 | 2 | 3 | 4 | 5;

/** ステップ 3 で写した残高と、その時点の支出の変更回数（schema §4.4・§5.3） */
export type BalancesEntry = { readonly balances: Balances; readonly atChangeCount: number };

/**
 * 精算の下書き。未入力を含む（domain-design §3.5）。
 * settlement-draft.ts の SettlementDraft（デビットの残高で精算する形）と入れ替えるまで、別のファイルに置く。
 */
export type SettlementDraft = {
  readonly cycleId: CycleId;
  readonly currentStep: WizardStep;
  readonly salary: BoundedYen | null; // ステップ 1
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly CostLine[]; // ステップ 2
  readonly balances: BalancesEntry | null; // ステップ 3
};
