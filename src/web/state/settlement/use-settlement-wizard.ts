// 月次精算ウィザード（Step 1〜5）の状態と API 呼び出し（要件 §5.3・§5.9、ui-design §5.2・§6.6）
import { useEffect, useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import {
  CheckTransferResponse,
  type CompletedSettlement,
  CompleteSettlementResponse,
  UndoLastSettlementResponse,
} from "../../../contract/settlement";
import {
  GetSettlementDraftResponse,
  type SettlementDraftResponse,
  StartSettlementResponse,
  type UpdateSettlementStep1Request,
  type UpdateSettlementStep2Request,
  type UpdateSettlementStep3Request,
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
  toggleStep2Occasional,
  unconfirmedStep2Names,
  updateStep2RowAmount,
} from "./step2-form";
import {
  type CardAmountField,
  type CardBreakdowns,
  createStep3Cards,
  parseStep3Cards,
  type Step3CardState,
  setStep3CardAmount,
} from "./step3-cards";

/** 下書きのあいだに行き来できるステップ。Step 5（完了）は確定のあとにだけ出る */
export type DraftStep = 1 | 2 | 3 | 4;
export type WizardStepNumber = 1 | 2 | 3 | 4 | 5;
type InputStep = 1 | 2 | 3;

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

/** Step 3 で写す 5 つの場所（要件 §5.3-3） */
export const BALANCE_PLACES = ["main", "debit", "suica", "paypay", "cash"] as const;
export type BalancePlace = (typeof BALANCE_PLACES)[number];

/** 引き落とし日を過ぎたばかりの定期支出と、写した残高に「まだ反映されていない」と選んだか */
export type RecentChargeState = SettlementDraftResponse["step3"]["recentCharges"][number];

export type Step3State = {
  readonly places: Readonly<Record<BalancePlace, string>>;
  readonly placeErrors: Readonly<Partial<Record<BalancePlace, string>>>;
  readonly recentCharges: readonly RecentChargeState[];
  readonly cards: readonly Step3CardState[];
};

/** 確定前・確定時の確認ダイアログ（ui-design §5.2 パターン 4）。複数の理由が同時に出うる */
export type CompleteConfirmState = {
  readonly lowVariableWarnings: readonly LowVariableItem[];
  readonly samePayPeriod: boolean;
  readonly unrecordedAmount: number | null;
  /** 今日が引き落とし日に当たる定期支出の項目名（Issue #122。画面だけの確認） */
  readonly chargeTodayNames: readonly string[];
};

const INPUT_AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：250,000）。";
const BALANCE_AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：120,000）。";

const NO_ACK: SettlementAcknowledged = {
  lowVariable: false,
  samePayPeriod: false,
  unrecorded: false,
};

/** サーバーの currentStep（下書きは 1〜4）を、画面で開くステップにする */
const clampDraftStep = (step: number): DraftStep => {
  if (step === 2 || step === 3 || step === 4) {
    return step;
  }
  return step >= 5 ? 4 : 1;
};

const parseBoundedInput = (text: string, max: number): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value <= max ? parsed.value : null;
};

/** 残高の欄は空欄を 0 円とみなす（使っていない場所は 0 円のままでよい。ui-design §6.6） */
const parseBalanceInput = (text: string): number | null =>
  text.trim() === "" ? 0 : parseBoundedInput(text, INPUT_AMOUNT_LIMIT);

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

const initialStep3State = (
  draft: SettlementDraftResponse,
  breakdowns: CardBreakdowns,
): Step3State => {
  const balances = draft.step3.balances;
  const placeText = (place: BalancePlace): string =>
    balances === null ? "" : String(balances[place]);
  return {
    places: {
      main: placeText("main"),
      debit: placeText("debit"),
      suica: placeText("suica"),
      paypay: placeText("paypay"),
      cash: placeText("cash"),
    },
    placeErrors: {},
    recentCharges: draft.step3.recentCharges,
    cards: createStep3Cards(draft.step3, breakdowns),
  };
};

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
  const [dirtyStep, setDirtyStep] = useState<InputStep | null>(null);

  const [acknowledged, setAcknowledged] = useState<SettlementAcknowledged>(NO_ACK);
  // 定期支出の引き落とし日当日の確認は、サーバーへ送らない画面だけの同意（Issue #122）
  const [chargeTodayConfirmed, setChargeTodayConfirmed] = useState(false);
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

  // サーバーは合計だけを持つので、この画面で保存した 2 つの額は画面で覚えておく
  const cardBreakdowns = useRef<CardBreakdowns>(new Map());

  const hydrateFromDraft = useRef((nextDraft: SettlementDraftResponse, step?: DraftStep) => {
    setDraft(nextDraft);
    setStep1(initialStep1State(nextDraft));
    setStep2(createStep2Form(nextDraft.step2));
    setStep3(initialStep3State(nextDraft, cardBreakdowns.current));
    setDirtyStep(null);
    if (step !== undefined) {
      setActiveStep(step);
    }
  }).current;

  const clearBanners = useRef(() => {
    setBannerError(null);
    setBannerReload(false);
    setAllowExitWithoutSave(false);
    setStatusNotice(null);
  }).current;

  /**
   * 入力のあるステップを編集した。Step 1〜3 のどれかを編集したら記録漏れの同意を、
   * 毎月変動の金額を編集したら低い変動費の同意を、取り消して確かめ直させる（ui-design §6.6）
   */
  const markEdited = (step: InputStep, options?: { readonly resetLowVariable?: boolean }) => {
    setDirtyStep(step);
    clearBanners();
    setChargeTodayConfirmed(false);
    setAcknowledged((current) => ({
      ...current,
      unrecorded: false,
      lowVariable: options?.resetLowVariable === true ? false : current.lowVariable,
    }));
  };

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
          unrecordedAmount: action.unrecordedAmount,
          chargeTodayNames: [],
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

  // --- Step 1 ---
  const updateStep1 = (patch: Partial<Step1State>) => {
    if (step1 === null) {
      return;
    }
    setStep1({ ...step1, ...patch });
    markEdited(1);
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

    if (salary === null || extraIncome === null || extraIncomeMemoError !== null) {
      setStep1({ ...current, salaryError, extraIncomeError, extraIncomeMemoError });
      return null;
    }
    return { salary, extraIncome, extraIncomeMemo: trimmedMemo === "" ? null : trimmedMemo };
  };

  // --- Step 2 ---
  const updateStep2 = (
    updater: (current: Step2FormState) => Step2FormState,
    options?: { readonly resetLowVariable?: boolean },
  ) => {
    if (step2 === null) {
      return;
    }
    setStep2(updater(step2));
    markEdited(2, options);
  };

  const setStep2Amount = (key: string, amountText: string) => {
    const targetRow = step2?.rows.find((row) => row.key === key);
    updateStep2((current) => updateStep2RowAmount(current, key, amountText), {
      resetLowVariable: targetRow?.kind === "variable",
    });
  };

  const fillStep2VariablePrevious = (key: string, previousAmount: number) => {
    updateStep2((current) => updateStep2RowAmount(current, key, String(previousAmount)), {
      resetLowVariable: true,
    });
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
      markEdited(2);
    } else {
      clearBanners();
    }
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

  // --- Step 3 ---
  const setBalanceText = (place: BalancePlace, text: string) => {
    if (step3 === null) {
      return;
    }
    const { [place]: _removed, ...restErrors } = step3.placeErrors;
    setStep3({ ...step3, places: { ...step3.places, [place]: text }, placeErrors: restErrors });
    markEdited(3);
  };

  const setChargeUnreflected = (recurringCostId: number, unreflected: boolean) => {
    if (step3 === null) {
      return;
    }
    setStep3({
      ...step3,
      recentCharges: step3.recentCharges.map((charge) =>
        charge.recurringCostId === recurringCostId ? { ...charge, unreflected } : charge,
      ),
    });
    markEdited(3);
  };

  const setCardAmountText = (cardId: number, field: CardAmountField, text: string) => {
    if (step3 === null) {
      return;
    }
    setStep3({ ...step3, cards: setStep3CardAmount(step3.cards, cardId, field, text) });
    markEdited(3);
  };

  const validateStep3 = (current: Step3State): UpdateSettlementStep3Request | null => {
    const main = parseBalanceInput(current.places.main);
    const debit = parseBalanceInput(current.places.debit);
    const suica = parseBalanceInput(current.places.suica);
    const paypay = parseBalanceInput(current.places.paypay);
    const cash = parseBalanceInput(current.places.cash);
    const parsedPlaces = { main, debit, suica, paypay, cash };
    const placeErrors = Object.fromEntries(
      BALANCE_PLACES.flatMap((place) =>
        parsedPlaces[place] === null ? [[place, BALANCE_AMOUNT_ERROR]] : [],
      ),
    );
    const parsedCards = parseStep3Cards(current.cards);
    if (
      main === null ||
      debit === null ||
      suica === null ||
      paypay === null ||
      cash === null ||
      !parsedCards.ok
    ) {
      setStep3({
        ...current,
        placeErrors,
        cards: parsedCards.ok ? current.cards : parsedCards.cards,
      });
      return null;
    }
    return {
      main,
      debit,
      suica,
      paypay,
      cash,
      cards: [...parsedCards.inputs],
      unreflectedCostIds: current.recentCharges
        .filter((charge) => charge.unreflected)
        .map((charge) => charge.recurringCostId),
    };
  };

  // --- 保存（Step 1〜3 で共通） ---
  const buildPayload = (step: InputStep) => {
    switch (step) {
      case 1:
        return step1 === null ? null : { step: "1" as const, json: validateStep1(step1) };
      case 2:
        return step2 === null ? null : { step: "2" as const, json: validateStep2(step2) };
      case 3:
        return step3 === null ? null : { step: "3" as const, json: validateStep3(step3) };
    }
  };

  /**
   * 今のステップを検証して保存する。
   * - "saved"：保存して targetStep へ移った
   * - "invalid"：入力が保存できる形でない（項目のエラーを出した）
   * - "failed"：API が失敗を返した（バナー等を出した）
   */
  const saveStep = async (
    step: InputStep,
    targetStep: DraftStep,
    options?: { readonly allowExit?: boolean },
  ): Promise<"saved" | "invalid" | "failed"> => {
    const built = buildPayload(step);
    if (built === null || built.json === null) {
      return "invalid";
    }
    const { json } = built;
    setBusy(true);
    clearBanners();
    const result = await call(
      () =>
        built.step === "1"
          ? api.settlement.draft.steps[":step"].$put({ param: { step: "1" }, json })
          : built.step === "2"
            ? api.settlement.draft.steps[":step"].$put({ param: { step: "2" }, json })
            : api.settlement.draft.steps[":step"].$put({ param: { step: "3" }, json }),
      StartSettlementResponse,
    );
    setBusy(false);
    if (result.kind !== "ok") {
      handleFailure(result, { allowExit: options?.allowExit === true });
      return "failed";
    }
    setCompleteBlockingErrors(null);
    if (step === 3 && step3 !== null) {
      const savedCards = parseStep3Cards(step3.cards);
      cardBreakdowns.current = savedCards.ok ? savedCards.breakdowns : new Map();
    }
    hydrateFromDraft(result.value, targetStep);
    return "saved";
  };

  // --- 確定 ---
  const submitComplete = async (ack: SettlementAcknowledged) => {
    setBusy(true);
    clearBanners();
    setCompleteBlockingErrors(null);
    const result = await call(
      () => api.settlement.draft.complete.$post({ json: { acknowledged: ack } }),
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

  /**
   * 「精算を確定する」。送る前に、画面で確かめることがあればダイアログを出す（ui-design §6.6 Step 4）。
   * - 見込みが記録漏れの確認を求めていて未同意（判定はサーバーの needsUnrecordedConfirmation）
   * - 今日が引き落とし日に当たる定期支出があり、まだ確かめていない（判定はサーバーの chargesToday）
   */
  const requestComplete = async () => {
    if (busy || draft === null || draft.preview.kind !== "ready") {
      return;
    }
    const { preview } = draft;
    const askUnrecorded = preview.needsUnrecordedConfirmation && !acknowledged.unrecorded;
    const chargeTodayNames = chargeTodayConfirmed
      ? []
      : preview.chargesToday.map((item) => item.name);
    if (askUnrecorded || chargeTodayNames.length > 0) {
      setCompleteConfirm({
        lowVariableWarnings: [],
        samePayPeriod: false,
        unrecordedAmount: askUnrecorded ? preview.result.unrecordedAmount : null,
        chargeTodayNames,
      });
      return;
    }
    await submitComplete(acknowledged);
  };

  const confirmCompleteDialog = () => {
    if (completeConfirm === null || busy) {
      return;
    }
    // すでに同意済みのフラグも保持したまま、ダイアログに出た理由の同意を加える（ui-design §5.2 パターン 4）
    const nextAck = mergeAcknowledged(acknowledged, {
      lowVariable: completeConfirm.lowVariableWarnings.length > 0,
      samePayPeriod: completeConfirm.samePayPeriod,
      unrecorded: completeConfirm.unrecordedAmount !== null,
    });
    setAcknowledged(nextAck);
    if (completeConfirm.chargeTodayNames.length > 0) {
      setChargeTodayConfirmed(true);
    }
    setCompleteConfirm(null);
    void submitComplete(nextAck);
  };

  // --- ステップの移動 ---
  const nextStep = async () => {
    if (busy || phase !== "draft") {
      return;
    }
    switch (activeStep) {
      case 1:
        await saveStep(1, 2);
        return;
      case 2: {
        if (step2 === null) {
          return;
        }
        const unconfirmed = unconfirmedStep2Names(step2.rows);
        if (unconfirmed.length > 0) {
          setBannerError(
            `未確定の項目があります：${unconfirmed.join("、")}。金額を入れてください（なければ 0 円）。`,
          );
          return;
        }
        await saveStep(2, 3);
        return;
      }
      case 3:
        await saveStep(3, 4);
        return;
      case 4:
        await requestComplete();
        return;
    }
  };

  const goToStep = async (target: DraftStep) => {
    if (busy || phase !== "draft" || target === activeStep || draft === null) {
      return;
    }
    if (dirtyStep !== null && dirtyStep === activeStep) {
      const outcome = await saveStep(dirtyStep, target);
      if (outcome === "invalid") {
        setDiscardTarget(target);
      }
      return;
    }
    clearBanners();
    setActiveStep(target);
  };

  const interrupt = async () => {
    if (busy) {
      return;
    }
    if (phase !== "draft" || dirtyStep === null || dirtyStep !== activeStep) {
      onNavigate("/settlements");
      return;
    }
    const outcome = await saveStep(dirtyStep, dirtyStep, { allowExit: true });
    if (outcome === "saved") {
      onNavigate("/settlements");
    } else if (outcome === "invalid") {
      setDiscardTarget("exit");
    }
  };

  const confirmDiscard = () => {
    if (discardTarget === null || draft === null) {
      return;
    }
    const target = discardTarget;
    setDiscardTarget(null);
    // 最後に保存した内容へ戻す
    hydrateFromDraft(draft);
    clearBanners();
    if (target === "exit") {
      onNavigate("/settlements");
      return;
    }
    setActiveStep(target);
  };

  // --- Step 5：振替チェックと直近の取り消し ---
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
    setUndoConfirmOpen(false);
    if (result.kind !== "ok") {
      setBusy(false);
      handleFailure(result);
      return;
    }
    setCompleted(null);
    setPhase("draft");
    setCompleteConfirm(null);
    setCompleteBlockingErrors(null);
    // 取り消した精算の同意は引き継がない。下書きを確かめ直してから確定させる
    setAcknowledged(NO_ACK);
    setChargeTodayConfirmed(false);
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

  const currentStepNumber: WizardStepNumber = phase === "completed" ? 5 : activeStep;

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
    acknowledged,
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
    setSalaryText: (text: string) => updateStep1({ salaryText: text, salaryError: null }),
    setExtraIncomeText: (text: string) =>
      updateStep1({ extraIncomeText: text, extraIncomeError: null }),
    setExtraIncomeMemo: (text: string) =>
      updateStep1({ extraIncomeMemo: text, extraIncomeMemoError: null }),
    setStep2Amount,
    fillStep2VariablePrevious,
    resetStep2Master: (key: string) =>
      updateStep2((current) => resetStep2RowToMaster(current, key)),
    toggleStep2OccasionalRow: (key: string, enabled: boolean) =>
      updateStep2((current) => toggleStep2Occasional(current, key, enabled)),
    changeAdhocName,
    changeAdhocAmount,
    submitAddAdhoc,
    deleteAdhoc: (key: string) => updateStep2((current) => removeAdhocRow(current, key)),
    setBalanceText,
    setChargeUnreflected,
    setCardAmountText,
    nextStep,
    goToStep,
    interrupt,
    confirmCompleteDialog,
    cancelCompleteDialog: () => setCompleteConfirm(null),
    toggleTransfer,
    openUndoDialog: () => setUndoConfirmOpen(true),
    cancelUndoDialog: () => setUndoConfirmOpen(false),
    confirmUndo,
    confirmDiscard,
    cancelDiscard: () => setDiscardTarget(null),
  };
};
