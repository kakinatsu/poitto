import type { CycleId } from "../ids";
import type { BoundedYen } from "../money/yen";
import type { CostLine } from "../recurring-cost/cost-line";

/** ウィザードのステップ（要件 §5.3） */
export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

/** ステップ 3 で入れた実残高と、その時点の変更回数（schema §4.4） */
export type DebitBalanceEntry = {
  readonly balance: BoundedYen;
  readonly atChangeCount: number;
};

/** ステップ 4 で確認した外部払いの合計と、確定した実績（schema §5.1） */
export type ExternalEntry = {
  readonly recordedTotal: BoundedYen;
  readonly actual: BoundedYen;
};

/** 精算の下書き。未入力を含む（domain-design §3.5） */
export type SettlementDraft = {
  readonly cycleId: CycleId;
  readonly currentStep: WizardStep;
  readonly salary: BoundedYen | null; // ステップ 1
  readonly extraIncome: BoundedYen;
  readonly costLines: readonly CostLine[]; // ステップ 2
  readonly debitBalance: DebitBalanceEntry | null; // ステップ 3
  readonly external: ExternalEntry | null; // ステップ 4
};

/** 今のサイクルの、日次入力の合計。どのサイクルの合計かを cycleId で持つ */
export type CurrentCycleTotals = {
  readonly cycleId: CycleId;
  readonly debitRecordedTotal: BoundedYen;
  readonly topUpTotal: BoundedYen;
  readonly externalRecordedTotal: BoundedYen;
};
