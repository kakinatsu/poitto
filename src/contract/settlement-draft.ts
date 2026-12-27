import { z } from "zod";
import { boundedAmount, nonNegativeInputAmount } from "./amount";
import { Balances, Step3BalancesInput } from "./balances";
import { plainDate } from "./calendar";
import { COST_LINES_MAX, CostLine, CostLineInput } from "./cost-line";
import { CompletionError } from "./error";
import { entityId } from "./id";
import { SweepRule } from "./settings";
import { PreviousActual, SettlementResult } from "./settlement-result";
import { name, optionalText } from "./text";

/** ウィザードのステップ（要件 §5.3。1〜5） */
export const WizardStep = z.number().int().min(1).max(5);

/**
 * 確定したときの計算の見込み（ステップ 4 の表示）。
 * 確認ダイアログ（低い変動費・同一給料期間・記録漏れ）は確認済みとみなして計算する。確定のときに改めて確かめる
 */
export const SettlementPreview = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("ready"),
    result: SettlementResult,
    needsUnrecordedConfirmation: z.boolean(),
    /**
     * 今日（JST）が引き落とし日に当たる定期支出の行（毎月の項目で今回 0 円の行と、「まだ反映されていない」と選ばれた行は除く。年払い積立は更新月だけ）。計算は「当日の分はもう引き落とされた」として扱うので、
     * 画面は確定の前に、銀行アプリの残高に反映済みかを確かめさせる（サーバーでは同意を検証しない。Issue #122）
     */
    chargesToday: z.array(z.strictObject({ recurringCostId: entityId, name })),
  }),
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
  /** 完了した精算がまだ無い（要件 §5.9） */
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
    /** null は未入力 */
    balances: Balances.nullable(),
    /** 写したあとに支出が追加・修正・削除された（schema §4.4） */
    stale: z.boolean(),
    /** 写したあとにカードが追加・アーカイブされ、写すべきカードの組が変わった */
    cardsChanged: z.boolean(),
    /** 今写すべきカード（アーカイブしていないカード） */
    activeCards: z.array(z.strictObject({ id: entityId, name })),
    /**
     * 引き落とし日を過ぎたばかりで、写した残高にまだ反映されていないことがある定期支出。
     * unreflected は、利用者が「まだ」と選んだか。amount の null は、毎月変動の金額が未確定
     */
    recentCharges: z.array(
      z.strictObject({
        recurringCostId: entityId,
        name,
        chargedOn: plainDate,
        amount: nonNegativeInputAmount.nullable(),
        unreflected: z.boolean(),
      }),
    ),
  }),
  /** 次のサイクルの変動費枠（今の予算の枠マスタから計算。上限超過時は null） */
  nextVariableBudget: boundedAmount.nullable(),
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

/** PUT /api/settlement/draft/steps/:step のパス。入力のあるステップ 1〜3 だけ */
export const SettlementStepParams = z.strictObject({ step: z.enum(["1", "2", "3"]) });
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

/** ステップ 3：5 つの場所の残高とカードの未払い、まだ反映されていない定期支出（要件 §5.3-3） */
export const UpdateSettlementStep3Request = z.strictObject({
  ...Step3BalancesInput.shape,
  unreflectedCostIds: z
    .array(entityId)
    .max(COST_LINES_MAX)
    .refine((ids) => new Set(ids).size === ids.length),
});
export type UpdateSettlementStep3Request = z.infer<typeof UpdateSettlementStep3Request>;

export const UpdateSettlementStepResponse = SettlementDraftResponse;
export type UpdateSettlementStepResponse = z.infer<typeof UpdateSettlementStepResponse>;

/**
 * POST /api/settlement/draft/complete（要件 §5.3-5）。
 * 確認ダイアログの同意を送る。同意が要るのに無ければ SettlementNotReady で拒む（domain-design §9）
 */
export const CompleteSettlementRequest = z.strictObject({
  acknowledged: z.strictObject({
    lowVariable: z.boolean(),
    samePayPeriod: z.boolean(),
    unrecorded: z.boolean(),
  }),
});
export type CompleteSettlementRequest = z.infer<typeof CompleteSettlementRequest>;
