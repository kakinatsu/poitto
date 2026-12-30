// 1か月の計画画面（/settings/plan）の状態と API 呼び出し（Issue #192）
import { useEffect, useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import {
  GetPlanResponse,
  type PlanBudgetBox,
  type PlanPeriod,
  type PlanRecurringCosts,
  type PlanResponse,
  PreviewPlanResponse,
  type PreviousPlanActual,
  UpdatePlanResponse,
} from "../../../contract/plan";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import { useDiscardConfirm } from "../use-discard-confirm";

export type PlanBoxDraftItem = {
  readonly id: number;
  readonly kind: PlanBudgetBox["kind"];
  readonly name: string;
  readonly amountText: string;
  readonly amountError: string | null;
  readonly cycleAmount: number | null;
};

const AMOUNT_RANGE_ERROR = "0 円以上 1 億円以下の整数で入れてください。";

const parseBoundedInput = (text: string): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value >= 0 && parsed.value <= INPUT_AMOUNT_LIMIT ? parsed.value : null;
};

const toDraftItem = (box: PlanBudgetBox): PlanBoxDraftItem => {
  switch (box.kind) {
    case "weekday":
      return {
        id: box.id,
        kind: "weekday",
        name: box.name,
        amountText: String(box.dailyAmount),
        amountError: null,
        cycleAmount: box.cycleAmount,
      };
    case "period":
      return {
        id: box.id,
        kind: "period",
        name: box.name,
        amountText: String(box.cycleAmount),
        amountError: null,
        cycleAmount: box.cycleAmount,
      };
  }
};

type ValidatedInput = {
  readonly salaryError: string | null;
  readonly boxErrors: ReadonlyMap<number, string | null>;
  readonly payload: {
    readonly defaultSalary: number;
    readonly budgetBoxes: readonly { readonly id: number; readonly amount: number }[];
  } | null;
};

const validateDraft = (salaryText: string, items: readonly PlanBoxDraftItem[]): ValidatedInput => {
  const salary = parseBoundedInput(salaryText);
  const salaryError = salary === null ? AMOUNT_RANGE_ERROR : null;
  const boxErrors = new Map<number, string | null>();
  const validBoxes: { readonly id: number; readonly amount: number }[] = [];
  for (const item of items) {
    const amount = parseBoundedInput(item.amountText);
    if (amount === null) {
      boxErrors.set(item.id, AMOUNT_RANGE_ERROR);
    } else {
      boxErrors.set(item.id, null);
      validBoxes.push({ id: item.id, amount });
    }
  }
  const payload =
    salary !== null && validBoxes.length === items.length
      ? { defaultSalary: salary, budgetBoxes: validBoxes }
      : null;
  return { salaryError, boxErrors, payload };
};

export const useMonthlyPlan = ({
  onAppStateChanged,
  onNotSetUp,
}: {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNotSetUp: () => Promise<void>;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [salaryText, setSalaryText] = useState("");
  const [salaryError, setSalaryError] = useState<string | null>(null);
  const [boxItems, setBoxItems] = useState<readonly PlanBoxDraftItem[]>([]);
  const [recurringCosts, setRecurringCosts] = useState<PlanRecurringCosts>({
    total: 0,
    includedCount: 0,
    unestimatedVariables: [],
    occasional: [],
  });
  const [period, setPeriod] = useState<PlanPeriod>({ start: "", end: "", weekdays: 0 });
  const [previousActual, setPreviousActual] = useState<PreviousPlanActual | null>(null);
  const [surplus, setSurplus] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const discard = useDiscardConfirm(dirty);

  const loadSeqRef = useRef(0);
  const previewSeqRef = useRef(0);
  const salaryTextRef = useRef(salaryText);
  salaryTextRef.current = salaryText;
  const boxItemsRef = useRef(boxItems);
  boxItemsRef.current = boxItems;
  const onAppStateChangedRef = useRef(onAppStateChanged);
  onAppStateChangedRef.current = onAppStateChanged;
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const applyServerPlan = (plan: PlanResponse) => {
    const nextSalaryText = String(plan.salary);
    const nextItems = plan.budgetBoxes.map(toDraftItem);
    salaryTextRef.current = nextSalaryText;
    boxItemsRef.current = nextItems;
    setSalaryText(nextSalaryText);
    setSalaryError(null);
    setBoxItems(nextItems);
    setRecurringCosts(plan.recurringCosts);
    setPeriod(plan.period);
    setPreviousActual(plan.previousActual);
    setSurplus(plan.surplus);
    setPreviewing(false);
    setPreviewError(null);
    setDirty(false);
    setBannerError(null);
    setBannerReload(false);
  };

  const load = useRef(async () => {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    previewSeqRef.current += 1;
    setPhase("loading");
    setLoadError(null);
    setUnavailableOverlay(null);
    const result = await call(() => api.plan.$get(), GetPlanResponse);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (result.kind === "ok") {
      applyServerPlan(result.value);
      setPhase("ready");
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "transition" && action.to === "/setup") {
      await onNotSetUpRef.current();
      return;
    }
    setLoadError(failureMessage(result) ?? "1か月の計画を読み込めませんでした。");
    setPhase("unavailable");
  }).current;

  useEffect(() => {
    void load();
    return () => {
      loadSeqRef.current += 1;
      previewSeqRef.current += 1;
    };
  }, [load]);

  const reload = () => {
    void load();
  };

  const requestPreview = (nextSalaryText: string, nextItems: readonly PlanBoxDraftItem[]) => {
    const validated = validateDraft(nextSalaryText, nextItems);
    const seq = previewSeqRef.current + 1;
    previewSeqRef.current = seq;

    if (validated.payload === null) {
      // 入力が途中・範囲外の間は前の額を残さず「—」にし、その欄にエラーを出す
      const invalidItems = nextItems.map((item) => {
        const error = validated.boxErrors.get(item.id) ?? null;
        return {
          ...item,
          amountError: error,
          cycleAmount: error !== null ? null : item.cycleAmount,
        };
      });
      boxItemsRef.current = invalidItems;
      setSalaryError(validated.salaryError);
      setBoxItems(invalidItems);
      setSurplus(null);
      setPreviewing(false);
      setPreviewError(null);
      return;
    }

    const clearedItems = nextItems.map((item) => ({ ...item, amountError: null }));
    boxItemsRef.current = clearedItems;
    setSalaryError(null);
    setBoxItems(clearedItems);
    setPreviewing(true);
    setPreviewError(null);

    const payload = validated.payload;
    void (async () => {
      const result = await call(
        () =>
          api.plan.preview.$post({
            json: {
              defaultSalary: payload.defaultSalary,
              budgetBoxes: [...payload.budgetBoxes],
            },
          }),
        PreviewPlanResponse,
      );
      if (previewSeqRef.current !== seq) {
        return;
      }
      setPreviewing(false);
      if (result.kind === "ok") {
        const cycleById = new Map(result.value.budgetBoxes.map((b) => [b.id, b.cycleAmount]));
        setBoxItems((current) =>
          current.map((item) => ({
            ...item,
            cycleAmount: cycleById.get(item.id) ?? item.cycleAmount,
          })),
        );
        setRecurringCosts(result.value.recurringCosts);
        setPeriod(result.value.period);
        setPreviousActual(result.value.previousActual);
        setSurplus(result.value.surplus);
        setPreviewError(null);
        return;
      }
      const action = classifyFailure(result);
      if (action.pattern === "transition" && action.to === "/setup") {
        await onNotSetUpRef.current();
        return;
      }
      setSurplus(null);
      setPreviewError(
        failureMessage(result) ?? "余る額の計算に失敗しました。もう一度試してください。",
      );
    })();
  };

  const setSalary = (value: string) => {
    salaryTextRef.current = value;
    setSalaryText(value);
    setDirty(true);
    setSavedNotice(null);
    setBannerError(null);
    setBannerReload(false);
    requestPreview(value, boxItemsRef.current);
  };

  const setBoxAmount = (id: number, value: string) => {
    const nextItems = boxItemsRef.current.map((item) =>
      item.id === id ? { ...item, amountText: value } : item,
    );
    boxItemsRef.current = nextItems;
    setBoxItems(nextItems);
    setDirty(true);
    setSavedNotice(null);
    setBannerError(null);
    setBannerReload(false);
    requestPreview(salaryTextRef.current, nextItems);
  };

  const retryPreview = () => {
    requestPreview(salaryTextRef.current, boxItemsRef.current);
  };

  const save = async (): Promise<boolean> => {
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);

    const validated = validateDraft(salaryTextRef.current, boxItemsRef.current);
    if (validated.payload === null) {
      setSalaryError(validated.salaryError);
      setBoxItems((current) =>
        current.map((item) => ({
          ...item,
          amountError: validated.boxErrors.get(item.id) ?? null,
        })),
      );
      setSurplus(null);
      return false;
    }

    previewSeqRef.current += 1;
    setPreviewing(false);
    setSaving(true);
    const payload = validated.payload;
    const result = await call(
      () =>
        api.plan.$put({
          json: {
            defaultSalary: payload.defaultSalary,
            budgetBoxes: [...payload.budgetBoxes],
          },
        }),
      UpdatePlanResponse,
    );
    if (result.kind === "ok") {
      applyServerPlan(result.value);
      setSaving(false);
      setSavedNotice("1か月の計画を保存しました");
      await onAppStateChangedRef.current();
      return true;
    }

    const action = classifyFailure(result);
    switch (action.pattern) {
      case "transition":
        if (action.to === "/setup") {
          await onNotSetUpRef.current();
          return false;
        }
        setSaving(false);
        setBannerError(failureMessage(result));
        setBannerReload(false);
        return false;
      case "unavailable":
        setSaving(false);
        setUnavailableOverlay(action.message);
        return false;
      case "banner":
        setSaving(false);
        setBannerError(action.message);
        setBannerReload(action.reloadRecommended);
        return false;
      case "inline":
        setSaving(false);
        setBannerError(action.message);
        setBannerReload(false);
        return false;
      case "blocking_list":
      case "confirm":
        setSaving(false);
        setBannerError(failureMessage(result));
        setBannerReload(false);
        return false;
    }
  };

  const hasInputError = salaryError !== null || boxItems.some((item) => item.amountError !== null);

  return {
    phase,
    loadError,
    unavailableOverlay,
    salaryText,
    salaryError,
    boxItems,
    recurringCosts,
    period,
    previousActual,
    surplus,
    previewing,
    previewError,
    dirty,
    saving,
    hasInputError,
    bannerError,
    bannerReload,
    savedNotice,
    reload,
    retryFromUnavailable: () => setUnavailableOverlay(null),
    dismissSavedNotice: () => setSavedNotice(null),
    setSalary,
    setBoxAmount,
    retryPreview,
    save,
    ...discard,
  };
};
