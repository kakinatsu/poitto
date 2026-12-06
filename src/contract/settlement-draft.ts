import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount, signedAmount } from "./amount";
import { COST_LINES_MAX, CostLine, CostLineInput } from "./cost-line";
import { CompletionError } from "./error";
import { entityId } from "./id";
import { SweepRule } from "./settings";
import { PreviousActual, SettlementResult } from "./settlement-result";
import { optionalText } from "./text";

/** ウィザードのステップ（要件 §5.3。1〜6） */
export const WizardStep = z.number().int().min(1).max(6);

/**
 * 確定したときの計算の見込み（ステップ 5 の表示）。
 * 確認ダイアログ（低い変動費・同一給料期間）は確認済みとみなして計算する。確定のときに改めて確かめる
 */
export const SettlementPreview = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("ready"), result: SettlementResult }),
  z.strictObject({ kind: z.literal("not_ready"), errors: z.array(CompletionError).min(1) }),
]);
export type SettlementPreview = z.infer<typeof SettlementPreview>;

/**
 * 精算の下書き（GET・POST /api/settlement/draft、各ステップの更新の応答）。
 * 日次入力の合計は、読んだ時点の最新の値（要件 §5.3 の再集計）
 */
export const SettlementDraftResponse = z.strictObject({
  cycleId: entityId,
  currentStep: WizardStep,
  /** 完了した精算がまだ無い。pre_start の行が出る（要件 §5.9） */
  isFirstSettlement: z.boolean(),
  /** 今のサイクルの開始日より後、今日までに給料日が無い。開始時に確認ダイアログを出す（要件 §5.3） */
  samePayPeriod: z.boolean(),
  step1: z.strictObject({
    /** null は未入力。画面は defaultSalary を初期値にする */
    salary: nonNegativeInputAmount.nullable(),
    defaultSalary: nonNegativeInputAmount,
    extraIncome: nonNegativeInputAmount,
    extraIncomeMemo: optionalText,
  }),
  step2: z.strictObject({
    lines: z.array(CostLine),
    /** 前回の精算の毎月変動の実績。前回が無ければ空（要件 §5.3-2） */
    previousActuals: z.array(PreviousActual),
    /** 前回 0 円だった不定期の項目（「今月請求の可能性あり」） */
    occasionalHints: z.array(entityId),
    /** 給料月が更新月の年払いの項目 */
    renewalReminders: z.array(entityId),
  }),
  step3: z.strictObject({
    debitOpeningBalance: nonNegativeInputAmount,
    topUpTotal: boundedAmount,
    debitRecordedTotal: boundedAmount,
    debitTheoreticalBalance: signedAmount,
    /** null は未入力。stale は、入力の後にデビットの支出か途中補充が変わり、入れ直しが要る（schema §4.4） */
    actualBalance: z.strictObject({ value: nonNegativeInputAmount, stale: z.boolean() }).nullable(),
  }),
  step4: z.strictObject({
    /** 今の外部払いの入力合計（ステップ 4 の初期値） */
    recordedTotal: boundedAmount,
    /** カテゴリ別の内訳（参考表示。要件 §5.3-4） */
    byCategory: z.array(z.strictObject({ categoryId: entityId, total: boundedAmount })),
    /** null は未確認。stale は、確認した合計が今の合計と違い、確認し直しが要る（schema §5.1） */
    confirmed: z
      .strictObject({ recordedTotal: boundedAmount, actual: boundedAmount, stale: z.boolean() })
      .nullable(),
  }),
  /** 次のサイクルの変動費枠と配分ルール（今の設定。確定のときに写す） */
  nextVariableBudget: nonNegativeInputAmount,
  sweepRule: SweepRule,
  preview: SettlementPreview,
});
export type SettlementDraftResponse = z.infer<typeof SettlementDraftResponse>;

/** GET /api/settlement/draft */
export const GetSettlementDraftResponse = SettlementDraftResponse;
export type GetSettlementDraftResponse = z.infer<typeof GetSettlementDraftResponse>;

/** POST /api/settlement/draft。下書きが無ければ作り、あれば再開する（マスタの変更を反映する。要件 §5.3） */
export const StartSettlementRequest = z.strictObject({});
export type StartSettlementRequest = z.infer<typeof StartSettlementRequest>;

export const StartSettlementResponse = SettlementDraftResponse;
export type StartSettlementResponse = z.infer<typeof StartSettlementResponse>;

/** PUT /api/settlement/draft/steps/:step のパス。入力のあるステップ 1〜4 だけ */
export const SettlementStepParams = z.strictObject({ step: z.enum(["1", "2", "3", "4"]) });
export type SettlementStepParams = z.infer<typeof SettlementStepParams>;

/** ステップ 1：収入（要件 §5.3-1）。すべての項目を送る */
export const UpdateSettlementStep1Request = z.strictObject({
  salary: nonNegativeInputAmount,
  extraIncome: nonNegativeInputAmount,
  extraIncomeMemo: optionalText,
});
export type UpdateSettlementStep1Request = z.infer<typeof UpdateSettlementStep1Request>;

/** ステップ 2：定期支出・臨時固定費の行（要件 §5.3-2）。行の並びをまるごと送る */
export const UpdateSettlementStep2Request = z.strictObject({
  lines: z.array(CostLineInput).max(COST_LINES_MAX),
});
export type UpdateSettlementStep2Request = z.infer<typeof UpdateSettlementStep2Request>;

/** ステップ 3：デビット口座の精算時実残高（要件 §5.3-3） */
export const UpdateSettlementStep3Request = z.strictObject({
  debitActualBalance: nonNegativeInputAmount,
});
export type UpdateSettlementStep3Request = z.infer<typeof UpdateSettlementStep3Request>;

/**
 * ステップ 4：外部払いの実績（要件 §5.3-4）。
 * recordedTotal は、画面に表示していた入力合計。今の合計と違えば ExternalTotalChanged で拒む。
 * 画面を開いている間に外部払いが入っても、古い合計のまま確認しないようにするため（schema §5.1）
 */
export const UpdateSettlementStep4Request = z.strictObject({
  recordedTotal: boundedAmount,
  /** 外部払い実績。1億円の上限は適用しない（要件 §6 外部払い実績） */
  externalActual: boundedAmount,
});
export type UpdateSettlementStep4Request = z.infer<typeof UpdateSettlementStep4Request>;

export const UpdateSettlementStepResponse = SettlementDraftResponse;
export type UpdateSettlementStepResponse = z.infer<typeof UpdateSettlementStepResponse>;

/**
 * POST /api/settlement/draft/complete（要件 §5.3-6）。
 * 確認ダイアログの同意を送る。同意が要るのに無ければ SettlementNotReady で拒む（domain-design §9）
 */
export const CompleteSettlementRequest = z.strictObject({
  acknowledged: z.strictObject({
    lowVariable: z.boolean(),
    samePayPeriod: z.boolean(),
  }),
});
export type CompleteSettlementRequest = z.infer<typeof CompleteSettlementRequest>;
