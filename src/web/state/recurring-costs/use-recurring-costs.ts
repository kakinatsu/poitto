// 定期支出マスタ（および初回定期支出案内）の状態と API 呼び出し（要件 §5.4・§5.9、ui-design §5.2・§6.1・§6.8）
import { useEffect, useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import {
  type CostGroup,
  ListRecurringCostsResponse,
  RECURRING_COSTS_MAX,
  type RecurringCost,
  type RecurringCostKind,
  type UpdateRecurringCostsRequest,
  UpdateRecurringCostsResponse,
} from "../../../contract/recurring-cost";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { isoDateYearMonth, parseDayOfMonth, parseIntervalMonths } from "../../format/date";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import { moveItem } from "../move-item";
import { useDiscardConfirm } from "../use-discard-confirm";

export type CostGroupOption = CostGroup;
export type RecurringCostKindOption = RecurringCostKind;

const PRESET_INTERVALS = [2, 3, 4, 6, 12, 24] as const;
type PresetInterval = (typeof PRESET_INTERVALS)[number];
export type IntervalPreset = PresetInterval | "custom";

const isPresetInterval = (months: number): months is PresetInterval =>
  PRESET_INTERVALS.some((preset) => preset === months);

const toIntervalPreset = (months: number): IntervalPreset =>
  isPresetInterval(months) ? months : "custom";

export type RecurringCostDraftItem = {
  readonly key: string;
  readonly id: number | null;
  readonly wasArchived: boolean;
  readonly name: string;
  readonly costGroup: CostGroupOption;
  readonly chargeDay: number;
  readonly kind: RecurringCostKindOption;
  readonly amount: number;
  readonly chargeAmount: number;
  readonly intervalMonths: number;
  readonly renewalYear: number;
  readonly renewalMonth: number;
  /** サーバーから受け取ったまとめ払い積立の月割り積立額。新規追加や金額・間隔変更後は null（画面で確定計算しない：ui-design §7.2） */
  readonly installment: number | null;
  /** サーバーから受け取った次回引き落とし日（YYYY-MM-DD）。新規追加や予定変更後は null */
  readonly nextChargeDate: string | null;
  readonly referenceAmount: number | null;
};

export type RecurringCostEditorState = {
  readonly mode: "add" | "edit";
  readonly targetKey: string | null;
  readonly name: string;
  readonly costGroup: CostGroupOption;
  readonly chargeDayText: string;
  readonly kind: RecurringCostKindOption;
  readonly amountText: string;
  readonly chargeAmountText: string;
  readonly intervalPreset: IntervalPreset;
  readonly customIntervalText: string;
  readonly renewalYear: number;
  readonly renewalMonth: number;
  readonly referenceAmountText: string;
  readonly originalChargeAmount: number | null;
  readonly originalIntervalMonths: number | null;
  readonly originalInstallment: number | null;
  readonly originalRenewalYear: number | null;
  readonly originalRenewalMonth: number | null;
  readonly originalChargeDay: number | null;
  readonly originalNextChargeDate: string | null;
  readonly nameError: string | null;
  readonly chargeDayError: string | null;
  readonly amountError: string | null;
  readonly chargeAmountError: string | null;
  readonly intervalMonthsError: string | null;
  readonly renewalYearError: string | null;
  readonly renewalMonthError: string | null;
  readonly referenceAmountError: string | null;
};

type YearMonth = { readonly year: number; readonly month: number };

const toDraftItem = (cost: RecurringCost, todayYm: YearMonth): RecurringCostDraftItem => {
  const base = {
    key: `existing-${cost.id}`,
    id: cost.id,
    wasArchived: cost.archived,
    name: cost.name,
    costGroup: cost.costGroup,
    chargeDay: cost.chargeDay,
  };
  switch (cost.kind) {
    case "fixed":
      return {
        ...base,
        kind: "fixed",
        amount: cost.amount,
        chargeAmount: 0,
        intervalMonths: 12,
        renewalYear: todayYm.year,
        renewalMonth: todayYm.month,
        installment: null,
        nextChargeDate: null,
        referenceAmount: null,
      };
    case "annual_reserve":
      return {
        ...base,
        kind: "annual_reserve",
        amount: 0,
        chargeAmount: cost.chargeAmount,
        intervalMonths: cost.intervalMonths,
        renewalYear: cost.nextChargeMonth?.year ?? cost.renewalYear ?? todayYm.year,
        renewalMonth: cost.nextChargeMonth?.month ?? cost.renewalMonth,
        installment: cost.installment,
        nextChargeDate: cost.nextChargeDate,
        referenceAmount: null,
      };
    case "variable":
    case "occasional":
      return {
        ...base,
        kind: cost.kind,
        amount: 0,
        chargeAmount: 0,
        intervalMonths: 12,
        renewalYear: todayYm.year,
        renewalMonth: todayYm.month,
        installment: null,
        nextChargeDate: null,
        referenceAmount: cost.referenceAmount,
      };
  }
};

const toRequestItem = (
  item: RecurringCostDraftItem,
  archived: boolean,
): UpdateRecurringCostsRequest["recurringCosts"][number] => {
  const common = {
    id: item.id,
    name: item.name,
    costGroup: item.costGroup,
    chargeDay: item.chargeDay,
    archived,
  };
  switch (item.kind) {
    case "fixed":
      return { ...common, kind: "fixed", amount: item.amount };
    case "annual_reserve":
      return {
        ...common,
        kind: "annual_reserve",
        chargeAmount: item.chargeAmount,
        intervalMonths: item.intervalMonths,
        renewalMonth: item.renewalMonth,
        renewalYear: item.renewalYear,
      };
    case "variable":
      return { ...common, kind: "variable", referenceAmount: item.referenceAmount };
    case "occasional":
      return { ...common, kind: "occasional", referenceAmount: item.referenceAmount };
  }
};

const readBoundedYen = (text: string, min: number): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value >= min && parsed.value <= INPUT_AMOUNT_LIMIT
    ? parsed.value
    : null;
};

export const useRecurringCosts = ({
  onNotSetUp,
  onSaved,
}: {
  readonly onNotSetUp: () => Promise<void>;
  readonly onSaved?: () => void;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [todayYearMonth, setTodayYearMonth] = useState<YearMonth>({ year: 2026, month: 1 });
  const [activeItems, setActiveItems] = useState<readonly RecurringCostDraftItem[]>([]);
  const [archivedItems, setArchivedItems] = useState<readonly RecurringCostDraftItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [editor, setEditor] = useState<RecurringCostEditorState | null>(null);
  const discard = useDiscardConfirm(dirty);

  const nextNewKeySeq = useRef(0);
  const loadSeqRef = useRef(0);
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const applyServerList = (response: ListRecurringCostsResponse) => {
    const todayYm = isoDateYearMonth(response.today);
    const drafts = response.recurringCosts.map((cost) => toDraftItem(cost, todayYm));
    setTodayYearMonth(todayYm);
    setActiveItems(drafts.filter((item) => !item.wasArchived));
    setArchivedItems(drafts.filter((item) => item.wasArchived));
    setDirty(false);
    setBannerError(null);
    setBannerReload(false);
  };

  const load = useRef(async () => {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setPhase("loading");
    setLoadError(null);
    setUnavailableOverlay(null);
    const result = await call(() => api["recurring-costs"].$get(), ListRecurringCostsResponse);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (result.kind === "ok") {
      applyServerList(result.value);
      setPhase("ready");
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "transition" && action.to === "/setup") {
      await onNotSetUpRef.current();
      return;
    }
    setLoadError(failureMessage(result) ?? "定期支出を読み込めませんでした。");
    setPhase("unavailable");
  }).current;

  useEffect(() => {
    void load();
    return () => {
      loadSeqRef.current += 1;
    };
  }, [load]);

  const reload = () => {
    void load();
  };

  const openAdd = () => {
    setSavedNotice(null);
    setEditor({
      mode: "add",
      targetKey: null,
      name: "",
      costGroup: "living",
      chargeDayText: "",
      kind: "fixed",
      amountText: "",
      chargeAmountText: "",
      intervalPreset: 12,
      customIntervalText: "",
      renewalYear: todayYearMonth.year,
      renewalMonth: todayYearMonth.month,
      referenceAmountText: "",
      originalChargeAmount: null,
      originalIntervalMonths: null,
      originalInstallment: null,
      originalRenewalYear: null,
      originalRenewalMonth: null,
      originalChargeDay: null,
      originalNextChargeDate: null,
      nameError: null,
      chargeDayError: null,
      amountError: null,
      chargeAmountError: null,
      intervalMonthsError: null,
      renewalYearError: null,
      renewalMonthError: null,
      referenceAmountError: null,
    });
  };

  const openEdit = (key: string) => {
    const item = activeItems.find((entry) => entry.key === key);
    if (item === undefined) {
      return;
    }
    const isReserve = item.kind === "annual_reserve";
    const preset = isReserve ? toIntervalPreset(item.intervalMonths) : 12;
    setSavedNotice(null);
    setEditor({
      mode: "edit",
      targetKey: item.key,
      name: item.name,
      costGroup: item.costGroup,
      chargeDayText: String(item.chargeDay),
      kind: item.kind,
      amountText: item.kind === "fixed" ? String(item.amount) : "",
      chargeAmountText: isReserve ? String(item.chargeAmount) : "",
      intervalPreset: preset,
      customIntervalText: isReserve && preset === "custom" ? String(item.intervalMonths) : "",
      renewalYear: isReserve ? item.renewalYear : todayYearMonth.year,
      renewalMonth: isReserve ? item.renewalMonth : todayYearMonth.month,
      referenceAmountText:
        (item.kind === "variable" || item.kind === "occasional") && item.referenceAmount !== null
          ? String(item.referenceAmount)
          : "",
      originalChargeAmount: isReserve ? item.chargeAmount : null,
      originalIntervalMonths: isReserve ? item.intervalMonths : null,
      originalInstallment: isReserve ? item.installment : null,
      originalRenewalYear: isReserve ? item.renewalYear : null,
      originalRenewalMonth: isReserve ? item.renewalMonth : null,
      originalChargeDay: isReserve ? item.chargeDay : null,
      originalNextChargeDate: isReserve ? item.nextChargeDate : null,
      nameError: null,
      chargeDayError: null,
      amountError: null,
      chargeAmountError: null,
      intervalMonthsError: null,
      renewalYearError: null,
      renewalMonthError: null,
      referenceAmountError: null,
    });
  };

  const closeEditor = () => setEditor(null);

  const updateEditor = (patch: Partial<RecurringCostEditorState>) => {
    setEditor((current) => (current === null ? null : { ...current, ...patch }));
  };

  const applyEditor = (): boolean => {
    if (editor === null) {
      return false;
    }
    const trimmedName = editor.name.trim();
    const nameError =
      trimmedName === "" || trimmedName.length > NAME_MAX_LENGTH
        ? `項目名は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`
        : null;
    const chargeDay = parseDayOfMonth(editor.chargeDayText);
    const chargeDayError =
      chargeDay === null ? "引き落とし日は 1〜31 の整数で入れてください（例：27）。" : null;

    let amountError: string | null = null;
    let chargeAmountError: string | null = null;
    let intervalMonthsError: string | null = null;
    let renewalYearError: string | null = null;
    let renewalMonthError: string | null = null;
    let referenceAmountError: string | null = null;

    let amount = 0;
    let chargeAmount = 0;
    let intervalMonths = 12;
    let renewalYear = todayYearMonth.year;
    let renewalMonth = todayYearMonth.month;
    let installment: number | null = null;
    let nextChargeDate: string | null = null;
    let referenceAmount: number | null = null;

    switch (editor.kind) {
      case "fixed": {
        const parsed = readBoundedYen(editor.amountText, 0);
        if (parsed === null) {
          amountError = "0 円以上 1 億円以下の整数で入れてください（例：80,000）。";
        } else {
          amount = parsed;
        }
        break;
      }
      case "annual_reserve": {
        const parsedCharge = readBoundedYen(editor.chargeAmountText, 1);
        if (parsedCharge === null) {
          chargeAmountError = "1回の額は 1 円以上 1 億円以下の整数で入れてください（例：12,000）。";
        } else {
          chargeAmount = parsedCharge;
        }
        const parsedInterval =
          editor.intervalPreset === "custom"
            ? parseIntervalMonths(editor.customIntervalText)
            : editor.intervalPreset;
        if (parsedInterval === null) {
          intervalMonthsError = "間隔は 2〜60 の整数で入れてください（例：5）。";
        } else {
          intervalMonths = parsedInterval;
        }
        if (
          !Number.isInteger(editor.renewalYear) ||
          editor.renewalYear < 1900 ||
          editor.renewalYear > 9999
        ) {
          renewalYearError = "年は 1900〜9999 年から選んでください。";
        } else {
          renewalYear = editor.renewalYear;
        }
        if (
          !Number.isInteger(editor.renewalMonth) ||
          editor.renewalMonth < 1 ||
          editor.renewalMonth > 12
        ) {
          renewalMonthError = "月は 1〜12 月から選んでください。";
        } else {
          renewalMonth = editor.renewalMonth;
        }
        if (parsedCharge !== null && parsedInterval !== null) {
          installment =
            editor.originalChargeAmount === chargeAmount &&
            editor.originalIntervalMonths === intervalMonths
              ? editor.originalInstallment
              : null;
        }
        if (
          parsedInterval !== null &&
          renewalYearError === null &&
          renewalMonthError === null &&
          chargeDay !== null
        ) {
          nextChargeDate =
            editor.originalIntervalMonths === intervalMonths &&
            editor.originalRenewalYear === renewalYear &&
            editor.originalRenewalMonth === renewalMonth &&
            editor.originalChargeDay === chargeDay
              ? editor.originalNextChargeDate
              : null;
        }
        break;
      }
      case "variable":
      case "occasional": {
        if (editor.referenceAmountText.trim() === "") {
          referenceAmount = null;
        } else {
          const parsedRef = readBoundedYen(editor.referenceAmountText, 0);
          if (parsedRef === null) {
            referenceAmountError = "目安額は 0 円以上 1 億円以下の整数で入れてください。";
          } else {
            referenceAmount = parsedRef;
          }
        }
        break;
      }
    }

    if (
      nameError !== null ||
      chargeDay === null ||
      amountError !== null ||
      chargeAmountError !== null ||
      intervalMonthsError !== null ||
      renewalYearError !== null ||
      renewalMonthError !== null ||
      referenceAmountError !== null
    ) {
      updateEditor({
        nameError,
        chargeDayError,
        amountError,
        chargeAmountError,
        intervalMonthsError,
        renewalYearError,
        renewalMonthError,
        referenceAmountError,
      });
      return false;
    }

    if (editor.mode === "edit" && editor.targetKey !== null) {
      setActiveItems((items) =>
        items.map((item) =>
          item.key === editor.targetKey
            ? {
                ...item,
                name: trimmedName,
                costGroup: editor.costGroup,
                chargeDay,
                kind: editor.kind,
                amount,
                chargeAmount,
                intervalMonths,
                renewalYear,
                renewalMonth,
                installment,
                nextChargeDate,
                referenceAmount,
              }
            : item,
        ),
      );
    } else {
      nextNewKeySeq.current += 1;
      const newKey = `new-${nextNewKeySeq.current}`;
      setActiveItems((items) => [
        ...items,
        {
          key: newKey,
          id: null,
          wasArchived: false,
          name: trimmedName,
          costGroup: editor.costGroup,
          chargeDay,
          kind: editor.kind,
          amount,
          chargeAmount,
          intervalMonths,
          renewalYear,
          renewalMonth,
          installment,
          nextChargeDate,
          referenceAmount,
        },
      ]);
    }
    setDirty(true);
    setBannerError(null);
    setBannerReload(false);
    setEditor(null);
    return true;
  };

  const moveUp = (key: string) => {
    setActiveItems((items) => {
      const moved = moveItem(items, key, -1);
      if (moved !== items) {
        setDirty(true);
        setSavedNotice(null);
      }
      return moved;
    });
  };

  const moveDown = (key: string) => {
    setActiveItems((items) => {
      const moved = moveItem(items, key, 1);
      if (moved !== items) {
        setDirty(true);
        setSavedNotice(null);
      }
      return moved;
    });
  };

  const archiveItem = (key: string) => {
    const target = activeItems.find((item) => item.key === key);
    if (target === undefined) {
      return;
    }
    setActiveItems((items) => items.filter((item) => item.key !== key));
    if (target.id !== null) {
      setArchivedItems((items) => [...items, target]);
    }
    setDirty(true);
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);
  };

  const restoreItem = (key: string) => {
    const target = archivedItems.find((item) => item.key === key);
    if (target === undefined) {
      return;
    }
    setArchivedItems((items) => items.filter((item) => item.key !== key));
    setActiveItems((items) => [...items, target]);
    setDirty(true);
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);
  };

  const save = async (): Promise<boolean> => {
    // すでにサーバー上でアーカイブ済みの項目は変更していなければ送らず、上限枠を圧迫しない（contract/recurring-cost.ts）
    const newlyArchived = archivedItems.filter((item) => item.id !== null && !item.wasArchived);
    const payload = [
      ...activeItems.map((item) => toRequestItem(item, false)),
      ...newlyArchived.map((item) => toRequestItem(item, true)),
    ];
    if (payload.length > RECURRING_COSTS_MAX) {
      setBannerError(`一度に保存できる定期支出は ${RECURRING_COSTS_MAX} 件までです。`);
      setBannerReload(false);
      return false;
    }

    setSaving(true);
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);
    const result = await call(
      () => api["recurring-costs"].$put({ json: { recurringCosts: payload } }),
      UpdateRecurringCostsResponse,
    );
    if (result.kind === "ok") {
      applyServerList(result.value);
      setSaving(false);
      setSavedNotice("定期支出を保存しました");
      onSavedRef.current?.();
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
      case "blocking_list":
      case "confirm":
        setSaving(false);
        setBannerError(failureMessage(result));
        setBannerReload(false);
        return false;
    }
  };

  return {
    phase,
    loadError,
    unavailableOverlay,
    todayYear: todayYearMonth.year,
    activeItems,
    archivedItems,
    dirty,
    saving,
    bannerError,
    bannerReload,
    savedNotice,
    editor,
    reload,
    retryFromUnavailable: () => setUnavailableOverlay(null),
    dismissSavedNotice: () => setSavedNotice(null),
    openAdd,
    openEdit,
    closeEditor,
    setEditorName: (name: string) => updateEditor({ name, nameError: null }),
    setEditorCostGroup: (costGroup: CostGroupOption) => updateEditor({ costGroup }),
    setEditorChargeDayText: (chargeDayText: string) =>
      updateEditor({ chargeDayText, chargeDayError: null }),
    setEditorKind: (kind: RecurringCostKindOption) =>
      updateEditor({
        kind,
        amountError: null,
        chargeAmountError: null,
        intervalMonthsError: null,
        renewalYearError: null,
        renewalMonthError: null,
        referenceAmountError: null,
      }),
    setEditorAmountText: (amountText: string) => updateEditor({ amountText, amountError: null }),
    setEditorChargeAmountText: (chargeAmountText: string) =>
      updateEditor({ chargeAmountText, chargeAmountError: null }),
    setEditorIntervalPreset: (intervalPreset: IntervalPreset) =>
      updateEditor({ intervalPreset, intervalMonthsError: null }),
    setEditorCustomIntervalText: (customIntervalText: string) =>
      updateEditor({ customIntervalText, intervalMonthsError: null }),
    setEditorRenewalYear: (renewalYear: number) =>
      updateEditor({ renewalYear, renewalYearError: null }),
    setEditorRenewalMonth: (renewalMonth: number) =>
      updateEditor({ renewalMonth, renewalMonthError: null }),
    setEditorReferenceAmountText: (referenceAmountText: string) =>
      updateEditor({ referenceAmountText, referenceAmountError: null }),
    applyEditor,
    moveUp,
    moveDown,
    archiveItem,
    restoreItem,
    save,
    ...discard,
  };
};
