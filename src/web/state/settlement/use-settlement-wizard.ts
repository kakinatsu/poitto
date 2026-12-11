// 月次精算ウィザード（Step 1〜6）の状態と API 呼び出し（要件 §5.3・§5.9、ui-design §5.2・§6.6）
import { useEffect, useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT, TOTAL_AMOUNT_LIMIT } from "../../../contract/amount";
import {
  CheckTransferResponse,
  type CompletedSettlement,
  CompleteSettlementResponse,
  type SettlementTransfer,
  UndoLastSettlementResponse,
} from "../../../contract/settlement";
import type {
  UpdateSettlementStep1Request,
  UpdateSettlementStep2Request,
  UpdateSettlementStep3Request,
  UpdateSettlementStep4Request,
} from "../../../contract/settlement-draft";
import {
  GetSettlementDraftResponse,
  type SettlementDraftResponse,
  StartSettlementResponse,
} from "../../../contract/settlement-draft";
import { MEMO_MAX_LENGTH } from "../../../contract/text";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { type CallResult, call } from "../call";
import {
  type BlockingErrorItem,
  classifyCompletionErrors,
  classifyFailure,
  failureMessage,
  type LowVariableItem,
  mergeAcknowledged,
  type SettlementAcknowledged,
} from "../error-message";
import {
  addAdhocRow,
  buildStep2Payload,
  countUnconfirmedStep2,
  createStep2Form,
  removeAdhocRow,
  renewalReminderNames,
  resetStep2RowToMaster,
  type Step2FormState,
  setStep2AdhocAmount,
  setStep2AdhocName,
  setStep2PreStartZero,
  toggleStep2Occasional,
  unconfirmedStep2Names,
  updateStep2RowAmount,
} from "./step2-form";

export type DraftStep = 1 | 2 | 3 | 4 | 5;
export type WizardStepNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type SweepRuleView = SettlementDraftResponse["sweepRule"];
export type SettlementResultView = Extract<
  SettlementDraftResponse["preview"],
  { readonly kind: "ready" }
>["result"];
export type SettlementTransferView = SettlementTransfer;
export type CompletedSettlementView = CompletedSettlement;

export type Step1State = {
  readonly salaryText: string;
  readonly salaryWasUnset: boolean;
  readonly defaultSalary: number;
  readonly extraIncomeText: string;
  readonly extraIncomeMemo: string;
  readonly salaryError: string | null;
  readonly extraIncomeError: string | null;
  readonly extraIncomeMemoError: string | null;
};

export type Step3State = {
  readonly debitOpeningBalance: number;
  readonly topUpTotal: number;
  readonly debitRecordedTotal: number;
  readonly debitTheoreticalBalance: number;
  readonly actualBalanceStale: boolean;
  readonly debitActualText: string;
  readonly debitActualError: string | null;
};

export type Step4State = {
  readonly recordedTotal: number;
  readonly byCategory: readonly { readonly categoryId: number; readonly total: number }[];
  readonly confirmedActual: number | null;
  readonly confirmedStale: boolean;
  readonly externalActualText: string;
  readonly externalActualError: string | null;
  readonly overrideDirty: boolean;
};

export type CompleteConfirmState = {
  readonly lowVariableWarnings: readonly LowVariableItem[];
  readonly samePayPeriod: boolean;
};

const INPUT_AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：250,000）。";
const EXTERNAL_ACTUAL_ERROR = "0 円以上 1 兆円以下の整数で入れてください（例：12,000）。";

const clampDraftStep = (step: number): DraftStep => {
  if (step === 2 || step === 3 || step === 4 || step === 5) {
    return step;
  }
  return step >= 6 ? 5 : 1;
};

const parseBoundedInput = (text: string, max: number): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value <= max ? parsed.value : null;
};

const initialStep1State = (draft: SettlementDraftResponse): Step1State => ({
  salaryText:
    draft.step1.salary !== null ? String(draft.step1.salary) : String(draft.step1.defaultSalary),
  salaryWasUnset: draft.step1.salary === null,
  defaultSalary: draft.step1.defaultSalary,
  extraIncomeText: draft.step1.extraIncome > 0 ? String(draft.step1.extraIncome) : "",
  extraIncomeMemo: draft.step1.extraIncomeMemo ?? "",
  salaryError: null,
  extraIncomeError: null,
  extraIncomeMemoError: null,
});

const initialStep3State = (draft: SettlementDraftResponse): Step3State => ({
  debitOpeningBalance: draft.step3.debitOpeningBalance,
  topUpTotal: draft.step3.topUpTotal,
  debitRecordedTotal: draft.step3.debitRecordedTotal,
  debitTheoreticalBalance: draft.step3.debitTheoreticalBalance,
  actualBalanceStale: draft.step3.actualBalance?.stale ?? false,
  debitActualText:
    draft.step3.actualBalance !== null ? String(draft.step3.actualBalance.value) : "",
  debitActualError: null,
});

const initialStep4State = (draft: SettlementDraftResponse): Step4State => ({
  recordedTotal: draft.step4.recordedTotal,
  byCategory: draft.step4.byCategory,
  confirmedActual: draft.step4.confirmed !== null ? draft.step4.confirmed.actual : null,
  confirmedStale: draft.step4.confirmed?.stale ?? false,
  externalActualText:
    draft.step4.confirmed !== null && !draft.step4.confirmed.stale
      ? String(draft.step4.confirmed.actual)
      : String(draft.step4.recordedTotal),
  externalActualError: null,
  overrideDirty: false,
});

export const useSettlementWizard = (
  onAppStateChanged: () => Promise<void>,
  onNavigate: (to: string, replace?: boolean) => void,
) => {
  const [phase, setPhase] = useState<"loading" | "unavailable" | "draft" | "completed">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [draft, setDraft] = useState<SettlementDraftResponse | null>(null);
  const [completed, setCompleted] = useState<CompletedSettlement | null>(null);
  const [activeStep, setActiveStep] = useState<DraftStep>(1);

  const [step1, setStep1] = useState<Step1State | null>(null);
  const [step2, setStep2] = useState<Step2FormState | null>(null);
  const [step3, setStep3] = useState<Step3State | null>(null);
  const [step4, setStep4] = useState<Step4State | null>(null);
  const [dirtyStep, setDirtyStep] = useState<DraftStep | null>(null);

  const [acknowledged, setAcknowledged] = useState<SettlementAcknowledged>({
    lowVariable: false,
    samePayPeriod: false,
  });
  const [startConfirmOpen, setStartConfirmOpen] = useState(false);
  const [completeConfirm, setCompleteConfirm] = useState<CompleteConfirmState | null>(null);
  const [completeBlockingErrors, setCompleteBlockingErrors] = useState<
    readonly BlockingErrorItem[] | null
  >(null);
  const [undoConfirmOpen, setUndoConfirmOpen] = useState(false);
  const [discardTarget, setDiscardTarget] = useState<DraftStep | "exit" | null>(null);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [allowExitWithoutSave, setAllowExitWithoutSave] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [checkingTransferId, setCheckingTransferId] = useState<number | null>(null);

  const initRequestSeq = useRef(0);
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const acknowledgedRef = useRef(acknowledged);
  acknowledgedRef.current = acknowledged;

  const hydrateFromDraft = useRef(
    (nextDraft: SettlementDraftResponse, preserveStep?: DraftStep) => {
      setDraft(nextDraft);
      setStep1(initialStep1State(nextDraft));
      setStep2(createStep2Form(nextDraft.step2));
      setStep3(initialStep3State(nextDraft));
      setStep4(initialStep4State(nextDraft));
      setDirtyStep(null);
      if (preserveStep !== undefined) {
        setActiveStep(preserveStep);
      }
    },
  ).current;

  const resetFormFromDraft = (sourceDraft: SettlementDraftResponse, stepToReset: 1 | 2 | 3 | 4) => {
    switch (stepToReset) {
      case 1:
        setStep1(initialStep1State(sourceDraft));
        break;
      case 2:
        setStep2(createStep2Form(sourceDraft.step2));
        break;
      case 3:
        setStep3(initialStep3State(sourceDraft));
        break;
      case 4:
        setStep4(initialStep4State(sourceDraft));
        break;
    }
    setDirtyStep(null);
  };

  const clearBanners = useRef(() => {
    setBannerError(null);
    setBannerReload(false);
    setAllowExitWithoutSave(false);
    setStatusNotice(null);
  }).current;

  const handleFailure = (
    result: Exclude<CallResult<unknown>, { readonly kind: "ok" }>,
    options?: { readonly allowExit?: boolean },
  ) => {
    const action = classifyFailure(result);
    switch (action.pattern) {
      case "inline":
        setBannerError(action.message);
        setBannerReload(false);
        setAllowExitWithoutSave(options?.allowExit === true);
        break;
      case "banner":
        setBannerError(action.message);
        setBannerReload(action.reloadRecommended);
        setAllowExitWithoutSave(options?.allowExit === true);
        break;
      case "blocking_list":
        setCompleteBlockingErrors(action.items);
        break;
      case "confirm":
        setCompleteConfirm({
          lowVariableWarnings: action.lowVariableWarnings,
          samePayPeriod: action.samePayPeriod,
        });
        break;
      case "transition":
        onNavigateRef.current(action.to, true);
        break;
      case "unavailable":
        setUnavailableOverlay(action.message);
        break;
    }
  };

  const startOrResume = useRef(async (keepStep?: DraftStep) => {
    const requestId = initRequestSeq.current + 1;
    initRequestSeq.current = requestId;
    setPhase("loading");
    setLoadError(null);
    setUnavailableOverlay(null);
    clearBanners();
    setCompleteBlockingErrors(null);
    setCompleteConfirm(null);

    const result = await call(
      () => api.settlement.draft.$post({ json: {} }),
      StartSettlementResponse,
    );
    if (initRequestSeq.current !== requestId) {
      return;
    }
    if (result.kind !== "ok") {
      const action = classifyFailure(result);
      if (action.pattern === "transition") {
        onNavigateRef.current(action.to, true);
        return;
      }
      setLoadError(failureMessage(result) ?? "");
      setPhase("unavailable");
      return;
    }

    const loadedDraft = result.value;
    hydrateFromDraft(loadedDraft, keepStep ?? clampDraftStep(loadedDraft.currentStep));
    setCompleted(null);
    setPhase("draft");
    if (loadedDraft.samePayPeriod && !acknowledgedRef.current.samePayPeriod) {
      setStartConfirmOpen(true);
    }
  }).current;

  useEffect(() => {
    void startOrResume();
  }, [startOrResume]);

  const refreshDraftInBackground = async (keepStep?: DraftStep) => {
    const result = await call(() => api.settlement.draft.$get(), GetSettlementDraftResponse);
    if (result.kind === "ok") {
      hydrateFromDraft(result.value, keepStep);
    }
  };

  const confirmStartSamePayPeriod = () => {
    setAcknowledged((current) => mergeAcknowledged(current, { samePayPeriod: true }));
    setStartConfirmOpen(false);
  };

  const cancelStartSamePayPeriod = () => {
    setStartConfirmOpen(false);
    onNavigate("/settlements");
  };

  // --- Step 1 actions ---
  const setSalaryText = (text: string) => {
    if (step1 === null) {
      return;
    }
    setStep1({ ...step1, salaryText: text, salaryError: null });
    setDirtyStep(1);
    clearBanners();
  };

  const setExtraIncomeText = (text: string) => {
    if (step1 === null) {
      return;
    }
    setStep1({ ...step1, extraIncomeText: text, extraIncomeError: null });
    setDirtyStep(1);
    clearBanners();
  };

  const setExtraIncomeMemo = (text: string) => {
    if (step1 === null) {
      return;
    }
    setStep1({ ...step1, extraIncomeMemo: text, extraIncomeMemoError: null });
    setDirtyStep(1);
    clearBanners();
  };

  const validateStep1 = (current: Step1State): UpdateSettlementStep1Request | null => {
    const salary = parseBoundedInput(current.salaryText, INPUT_AMOUNT_LIMIT);
    const extraIncome =
      current.extraIncomeText.trim() === ""
        ? 0
        : parseBoundedInput(current.extraIncomeText, INPUT_AMOUNT_LIMIT);
    const trimmedMemo = current.extraIncomeMemo.trim();

    const salaryError = salary === null ? INPUT_AMOUNT_ERROR : null;
    const extraIncomeError = extraIncome === null ? INPUT_AMOUNT_ERROR : null;
    const extraIncomeMemoError =
      trimmedMemo.length > MEMO_MAX_LENGTH
        ? `メモは ${MEMO_MAX_LENGTH} 文字以内にしてください。`
        : null;

    if (salaryError !== null || extraIncomeError !== null || extraIncomeMemoError !== null) {
      setStep1({ ...current, salaryError, extraIncomeError, extraIncomeMemoError });
      return null;
    }
    if (salary === null || extraIncome === null) {
      return null;
    }
    return {
      salary,
      extraIncome,
      extraIncomeMemo: trimmedMemo === "" ? null : trimmedMemo,
    };
  };

  const saveStep1 = async (
    payload: UpdateSettlementStep1Request,
    options?: { readonly targetStep?: DraftStep; readonly allowExit?: boolean },
  ): Promise<boolean> => {
    setBusy(true);
    clearBanners();
    const result = await call(
      () =>
        api.settlement.draft.steps[":step"].$put({
          param: { step: "1" },
          json: payload,
        }),
      StartSettlementResponse,
    );
    setBusy(false);
    if (result.kind !== "ok") {
      handleFailure(result, { allowExit: options?.allowExit === true });
      return false;
    }
    setCompleteBlockingErrors(null);
    hydrateFromDraft(result.value, options?.targetStep ?? 2);
    return true;
  };

  // --- Step 2 actions ---
  const updateStep2 = (
    updater: (current: Step2FormState) => Step2FormState,
    options?: { readonly resetLowVariable?: boolean },
  ) => {
    if (step2 === null) {
      return;
    }
    setStep2(updater(step2));
    setDirtyStep(2);
    clearBanners();
    if (options?.resetLowVariable === true) {
      setAcknowledged((current) =>
        current.lowVariable ? { ...current, lowVariable: false } : current,
      );
    }
  };

  const setStep2Amount = (key: string, amountText: string) => {
    if (step2 === null) {
      return;
    }
    const targetRow = step2.rows.find((row) => row.key === key);
    updateStep2((current) => updateStep2RowAmount(current, key, amountText), {
      resetLowVariable: targetRow?.kind === "variable",
    });
  };

  const fillStep2VariablePrevious = (key: string, previousAmount: number) => {
    updateStep2((current) => updateStep2RowAmount(current, key, String(previousAmount)), {
      resetLowVariable: true,
    });
  };

  const resetStep2Master = (key: string) => {
    updateStep2((current) => resetStep2RowToMaster(current, key));
  };

  const toggleStep2OccasionalRow = (key: string, enabled: boolean) => {
    updateStep2((current) => toggleStep2Occasional(current, key, enabled));
  };

  const setPreStartZero = () => {
    updateStep2((current) => setStep2PreStartZero(current));
  };

  const changeAdhocName = (name: string) => {
    if (step2 === null) {
      return;
    }
    setStep2(setStep2AdhocName(step2, name));
    clearBanners();
  };

  const changeAdhocAmount = (amountText: string) => {
    if (step2 === null) {
      return;
    }
    setStep2(setStep2AdhocAmount(step2, amountText));
    clearBanners();
  };

  const submitAddAdhoc = () => {
    if (step2 === null) {
      return;
    }
    const { next, added } = addAdhocRow(step2);
    setStep2(next);
    if (added) {
      setDirtyStep(2);
    }
    clearBanners();
  };

  const deleteAdhoc = (key: string) => {
    updateStep2((current) => removeAdhocRow(current, key));
  };

  const validateStep2 = (current: Step2FormState): UpdateSettlementStep2Request | null => {
    const built = buildStep2Payload(current);
    if (!built.ok) {
      setStep2({
        ...current,
        rowErrors: built.rowErrors,
        adhocSubmitError: built.adhocSubmitError,
      });
      return null;
    }
    return { lines: [...built.lines] };
  };

  const saveStep2 = async (
    payload: UpdateSettlementStep2Request,
    options?: { readonly targetStep?: DraftStep; readonly allowExit?: boolean },
  ): Promise<boolean> => {
    setBusy(true);
    clearBanners();
    const result = await call(
      () =>
        api.settlement.draft.steps[":step"].$put({
          param: { step: "2" },
          json: payload,
        }),
      StartSettlementResponse,
    );
    setBusy(false);
    if (result.kind !== "ok") {
      handleFailure(result, { allowExit: options?.allowExit === true });
      return false;
    }
    setCompleteBlockingErrors(null);
    hydrateFromDraft(result.value, options?.targetStep ?? 3);
    return true;
  };

  // --- Step 3 actions ---
  const setDebitActualText = (text: string) => {
    if (step3 === null) {
      return;
    }
    setStep3({ ...step3, debitActualText: text, debitActualError: null });
    setDirtyStep(3);
    clearBanners();
  };

  const validateStep3 = (current: Step3State): UpdateSettlementStep3Request | null => {
    const debitActualBalance = parseBoundedInput(current.debitActualText, INPUT_AMOUNT_LIMIT);
    if (debitActualBalance === null) {
      setStep3({
        ...current,
        debitActualError: "0 円以上 1 億円以下の整数で入れてください（例：18,000）。",
      });
      return null;
    }
    return { debitActualBalance };
  };

  const saveStep3 = async (
    payload: UpdateSettlementStep3Request,
    options?: { readonly targetStep?: DraftStep; readonly allowExit?: boolean },
  ): Promise<boolean> => {
    setBusy(true);
    clearBanners();
    const result = await call(
      () =>
        api.settlement.draft.steps[":step"].$put({
          param: { step: "3" },
          json: payload,
        }),
      StartSettlementResponse,
    );
    setBusy(false);
    if (result.kind !== "ok") {
      handleFailure(result, { allowExit: options?.allowExit === true });
      return false;
    }
    setCompleteBlockingErrors(null);
    hydrateFromDraft(result.value, options?.targetStep ?? 4);
    return true;
  };

  // --- Step 4 actions ---
  const setExternalActualText = (text: string) => {
    if (step4 === null) {
      return;
    }
    setStep4({
      ...step4,
      externalActualText: text,
      externalActualError: null,
      overrideDirty: true,
    });
    setDirtyStep(4);
    clearBanners();
  };

  const saveStep4 = async (
    payload: UpdateSettlementStep4Request,
    options?: { readonly targetStep?: DraftStep; readonly allowExit?: boolean },
  ): Promise<boolean> => {
    setBusy(true);
    clearBanners();
    const result = await call(
      () =>
        api.settlement.draft.steps[":step"].$put({
          param: { step: "4" },
          json: payload,
        }),
      StartSettlementResponse,
    );
    if (result.kind !== "ok") {
      if (result.kind === "failed" && result.error.type === "ExternalTotalChanged") {
        // 外部払いの日次合計が更新されたので最新の下書きを読み直しつつ警告バナーを保持する
        await refreshDraftInBackground();
      }
      setBusy(false);
      handleFailure(result, { allowExit: options?.allowExit === true });
      return false;
    }
    setBusy(false);
    setCompleteBlockingErrors(null);
    hydrateFromDraft(result.value, options?.targetStep ?? 5);
    return true;
  };

  const confirmRecordedExternal = async () => {
    if (step4 === null || busy) {
      return;
    }
    await saveStep4({
      recordedTotal: step4.recordedTotal,
      externalActual: step4.recordedTotal,
    });
  };

  const confirmEditedExternal = async () => {
    if (step4 === null || busy) {
      return;
    }
    const parsed = parseBoundedInput(step4.externalActualText, TOTAL_AMOUNT_LIMIT);
    if (parsed === null) {
      setStep4({ ...step4, externalActualError: EXTERNAL_ACTUAL_ERROR });
      return;
    }
    await saveStep4({
      recordedTotal: step4.recordedTotal,
      externalActual: parsed,
    });
  };

  // --- Step 5 completion ---
  const submitComplete = async (ackOverride?: SettlementAcknowledged) => {
    if (busy) {
      return;
    }
    setBusy(true);
    clearBanners();
    setCompleteBlockingErrors(null);
    const result = await call(
      () =>
        api.settlement.draft.complete.$post({
          json: { acknowledged: ackOverride ?? acknowledged },
        }),
      CompleteSettlementResponse,
    );
    if (result.kind !== "ok") {
      if (result.kind === "failed" && result.error.type === "SettlementNotReady") {
        const classified = classifyCompletionErrors(result.error.errors);
        if (classified.pattern === "blocking_list") {
          await refreshDraftInBackground();
        }
      }
      setBusy(false);
      handleFailure(result);
      return;
    }
    setCompleted(result.value);
    setPhase("completed");
    setCompleteConfirm(null);
    setCompleteBlockingErrors(null);
    setBusy(false);
    await onAppStateChanged();
  };

  const confirmCompleteDialog = () => {
    if (completeConfirm === null || busy) {
      return;
    }
    const nextAck = mergeAcknowledged(acknowledged, {
      lowVariable: completeConfirm.lowVariableWarnings.length > 0,
      samePayPeriod: completeConfirm.samePayPeriod,
    });
    setAcknowledged(nextAck);
    setCompleteConfirm(null);
    void submitComplete(nextAck);
  };

  const cancelCompleteDialog = () => {
    setCompleteConfirm(null);
  };

  // --- Navigation & Step progression ---
  const nextStep = async () => {
    if (busy || phase !== "draft") {
      return;
    }
    switch (activeStep) {
      case 1: {
        if (step1 === null) {
          return;
        }
        const payload = validateStep1(step1);
        if (payload !== null) {
          await saveStep1(payload, { targetStep: 2 });
        }
        return;
      }
      case 2: {
        if (step2 === null) {
          return;
        }
        const payload = validateStep2(step2);
        if (payload === null) {
          return;
        }
        const unconfirmed = unconfirmedStep2Names(step2.rows);
        if (unconfirmed.length > 0) {
          setBannerError(
            `未確定の項目があります：${unconfirmed.join("、")}。金額を入れてください（なければ 0 円）。`,
          );
          return;
        }
        await saveStep2(payload, { targetStep: 3 });
        return;
      }
      case 3: {
        if (step3 === null) {
          return;
        }
        const payload = validateStep3(step3);
        if (payload !== null) {
          await saveStep3(payload, { targetStep: 4 });
        }
        return;
      }
      case 4: {
        if (step4 === null) {
          return;
        }
        if (step4.overrideDirty) {
          await confirmEditedExternal();
          return;
        }
        if (step4.confirmedActual !== null && !step4.confirmedStale) {
          clearBanners();
          setActiveStep(5);
          return;
        }
        await confirmRecordedExternal();
        return;
      }
      case 5:
        await submitComplete();
        return;
    }
  };

  const goToStep = async (target: DraftStep) => {
    if (busy || phase !== "draft" || target === activeStep || draft === null) {
      return;
    }
    if (dirtyStep === activeStep) {
      switch (activeStep) {
        case 1: {
          if (step1 !== null) {
            const payload = validateStep1(step1);
            if (payload !== null) {
              await saveStep1(payload, { targetStep: target });
              return;
            }
            setDiscardTarget(target);
            return;
          }
          break;
        }
        case 2: {
          if (step2 !== null) {
            const payload = validateStep2(step2);
            if (payload !== null) {
              await saveStep2(payload, { targetStep: target });
              return;
            }
            setDiscardTarget(target);
            return;
          }
          break;
        }
        case 3: {
          if (step3 !== null) {
            const payload = validateStep3(step3);
            if (payload !== null) {
              await saveStep3(payload, { targetStep: target });
              return;
            }
            setDiscardTarget(target);
            return;
          }
          break;
        }
        case 4: {
          if (step4 !== null) {
            const parsed = parseBoundedInput(step4.externalActualText, TOTAL_AMOUNT_LIMIT);
            if (parsed !== null) {
              await saveStep4(
                { recordedTotal: step4.recordedTotal, externalActual: parsed },
                { targetStep: target },
              );
              return;
            }
            setDiscardTarget(target);
            return;
          }
          break;
        }
        case 5:
          break;
      }
    }
    clearBanners();
    setActiveStep(target);
  };

  const interrupt = async () => {
    if (busy) {
      return;
    }
    if (phase === "completed" || dirtyStep === null || dirtyStep !== activeStep) {
      onNavigate("/settlements");
      return;
    }
    switch (activeStep) {
      case 1: {
        if (step1 !== null) {
          const payload = validateStep1(step1);
          if (payload !== null) {
            const ok = await saveStep1(payload, { targetStep: 1, allowExit: true });
            if (!ok) {
              return;
            }
          } else {
            setDiscardTarget("exit");
            return;
          }
        }
        onNavigate("/settlements");
        return;
      }
      case 2: {
        if (step2 !== null) {
          const payload = validateStep2(step2);
          if (payload !== null) {
            const ok = await saveStep2(payload, { targetStep: 2, allowExit: true });
            if (!ok) {
              return;
            }
          } else {
            setDiscardTarget("exit");
            return;
          }
        }
        onNavigate("/settlements");
        return;
      }
      case 3: {
        if (step3 !== null) {
          const payload = validateStep3(step3);
          if (payload !== null) {
            const ok = await saveStep3(payload, { targetStep: 3, allowExit: true });
            if (!ok) {
              return;
            }
          } else {
            setDiscardTarget("exit");
            return;
          }
        }
        onNavigate("/settlements");
        return;
      }
      case 4: {
        if (step4 !== null) {
          const parsed = parseBoundedInput(step4.externalActualText, TOTAL_AMOUNT_LIMIT);
          if (parsed !== null) {
            const ok = await saveStep4(
              { recordedTotal: step4.recordedTotal, externalActual: parsed },
              { targetStep: 4, allowExit: true },
            );
            if (!ok) {
              return;
            }
          } else {
            setDiscardTarget("exit");
            return;
          }
        }
        onNavigate("/settlements");
        return;
      }
      case 5:
        onNavigate("/settlements");
        return;
    }
  };

  const confirmDiscard = () => {
    if (discardTarget === null || draft === null) {
      return;
    }
    const target = discardTarget;
    setDiscardTarget(null);
    if (activeStep !== 5) {
      resetFormFromDraft(draft, activeStep);
    }
    clearBanners();
    if (target === "exit") {
      onNavigate("/settlements");
      return;
    }
    setActiveStep(target);
  };

  // --- Step 6 transfer checklist & undo ---
  const toggleTransfer = async (transferId: number, checked: boolean) => {
    if (completed === null || checkingTransferId !== null || busy) {
      return;
    }
    setCheckingTransferId(transferId);
    clearBanners();
    const result = await call(
      () =>
        api.settlements[":id"].transfers[":transferId"].$patch({
          param: { id: String(completed.id), transferId: String(transferId) },
          json: { checked },
        }),
      CheckTransferResponse,
    );
    setCheckingTransferId(null);
    if (result.kind !== "ok") {
      handleFailure(result);
      return;
    }
    setCompleted({
      ...completed,
      transfers: completed.transfers.map((item) => (item.id === transferId ? result.value : item)),
    });
  };

  const confirmUndo = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    clearBanners();
    const result = await call(
      () => api.settlements.latest.undo.$post({ json: {} }),
      UndoLastSettlementResponse,
    );
    if (result.kind !== "ok") {
      setBusy(false);
      setUndoConfirmOpen(false);
      handleFailure(result);
      return;
    }
    setUndoConfirmOpen(false);
    setCompleted(null);
    setPhase("draft");
    setCompleteConfirm(null);
    setCompleteBlockingErrors(null);
    hydrateFromDraft(result.value, clampDraftStep(result.value.currentStep));
    setStatusNotice("直近の精算を取り消して下書きに戻しました。");
    setBusy(false);
    await onAppStateChanged();
  };

  const retryFromUnavailable = () => {
    if (draft === null && completed === null) {
      void startOrResume();
      return;
    }
    setUnavailableOverlay(null);
    if (phase === "draft") {
      void refreshDraftInBackground(activeStep);
    }
  };

  const previewBlockingItems = (): readonly BlockingErrorItem[] => {
    if (completeBlockingErrors !== null && completeBlockingErrors.length > 0) {
      return completeBlockingErrors;
    }
    if (draft === null || draft.preview.kind !== "not_ready") {
      return [];
    }
    const classified = classifyCompletionErrors(draft.preview.errors);
    return classified.pattern === "blocking_list" ? classified.items : [];
  };

  const currentStepNumber: WizardStepNumber = phase === "completed" ? 6 : activeStep;

  return {
    phase,
    loadError,
    unavailableOverlay,
    activeStep: currentStepNumber,
    draft,
    completed,
    step1,
    step2,
    step3,
    step4,
    unconfirmedStep2Count: step2 === null ? 0 : countUnconfirmedStep2(step2.rows),
    renewalReminders: step2 === null ? [] : renewalReminderNames(step2.rows),
    blockingErrors: previewBlockingItems(),
    startConfirmOpen,
    completeConfirm,
    undoConfirmOpen,
    discardConfirmOpen: discardTarget !== null,
    bannerError,
    bannerReload,
    allowExitWithoutSave,
    statusNotice,
    busy,
    checkingTransferId,
    reloadWizard: () => void startOrResume(phase === "draft" ? activeStep : undefined),
    retryFromUnavailable,
    exitWithoutSave: () => onNavigate("/settlements"),
    dismissStatusNotice: () => setStatusNotice(null),
    confirmStartSamePayPeriod,
    cancelStartSamePayPeriod,
    setSalaryText,
    setExtraIncomeText,
    setExtraIncomeMemo,
    setStep2Amount,
    fillStep2VariablePrevious,
    resetStep2Master,
    toggleStep2OccasionalRow,
    setPreStartZero,
    changeAdhocName,
    changeAdhocAmount,
    submitAddAdhoc,
    deleteAdhoc,
    setDebitActualText,
    setExternalActualText,
    confirmRecordedExternal,
    confirmEditedExternal,
    nextStep,
    goToStep,
    interrupt,
    confirmCompleteDialog,
    cancelCompleteDialog,
    toggleTransfer,
    openUndoDialog: () => setUndoConfirmOpen(true),
    cancelUndoDialog: () => setUndoConfirmOpen(false),
    confirmUndo,
    confirmDiscard,
    cancelDiscard: () => setDiscardTarget(null),
  };
};
