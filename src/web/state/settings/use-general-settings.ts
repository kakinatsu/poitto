// 基本設定・配分ルール画面（/settings/general）の状態と API 呼び出し（要件 §5.4、ui-design §5.2・§6.8）
import { useEffect, useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { ListCategoriesResponse } from "../../../contract/category";
import {
  GetSettingsResponse,
  type SweepRule,
  UpdateSettingsResponse,
} from "../../../contract/settings";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { parseDayOfMonth } from "../../format/date";
import { formatRatioPercent, parseRatioPercent } from "../../format/ratio";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

export type SweepRuleKindOption = SweepRule["kind"];

export type GeneralCategoryOption = {
  readonly id: number;
  readonly name: string;
};

const FULL_WIDTH_ZERO = "０".charCodeAt(0);
const OFFSET_DAYS_MAX = 27;

const parseOffsetDays = (text: string): number | null => {
  const digits = text
    .trim()
    .replace(/(?:日後|日)$/u, "")
    .trim()
    .replace(/[０-９]/gu, (c) => String(c.charCodeAt(0) - FULL_WIDTH_ZERO));
  if (!/^\d{1,2}$/u.test(digits)) {
    return null;
  }
  const value = Number(digits);
  return value >= 0 && value <= OFFSET_DAYS_MAX ? value : null;
};

const readBoundedYen = (text: string, min: number): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value >= min && parsed.value <= INPUT_AMOUNT_LIMIT
    ? parsed.value
    : null;
};

export const useGeneralSettings = ({
  onAppStateChanged,
  onNotSetUp,
}: {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNotSetUp: () => Promise<void>;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [activeCategories, setActiveCategories] = useState<readonly GeneralCategoryOption[]>([]);
  const [pushEnabled, setPushEnabled] = useState(false);

  const [paydayText, setPaydayText] = useState("");
  const [reminderOffsetDaysText, setReminderOffsetDaysText] = useState("");
  const [defaultSalaryText, setDefaultSalaryText] = useState("");
  const [variableBudgetText, setVariableBudgetText] = useState("");
  const [dailyCapAmountText, setDailyCapAmountText] = useState("");
  const [externalPaymentLabel, setExternalPaymentLabel] = useState("");
  const [shortcutDefaultCategoryId, setShortcutDefaultCategoryId] = useState<number | null>(null);
  const [sweepRuleKind, setSweepRuleKind] = useState<SweepRuleKindOption>("savings_only");
  const [sweepLabel, setSweepLabel] = useState("");
  const [sweepFixedAmountText, setSweepFixedAmountText] = useState("");
  const [sweepRatioText, setSweepRatioText] = useState("");

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  const [paydayError, setPaydayError] = useState<string | null>(null);
  const [reminderOffsetDaysError, setReminderOffsetDaysError] = useState<string | null>(null);
  const [defaultSalaryError, setDefaultSalaryError] = useState<string | null>(null);
  const [variableBudgetError, setVariableBudgetError] = useState<string | null>(null);
  const [dailyCapAmountError, setDailyCapAmountError] = useState<string | null>(null);
  const [externalPaymentLabelError, setExternalPaymentLabelError] = useState<string | null>(null);
  const [sweepLabelError, setSweepLabelError] = useState<string | null>(null);
  const [sweepFixedAmountError, setSweepFixedAmountError] = useState<string | null>(null);
  const [sweepRatioError, setSweepRatioError] = useState<string | null>(null);

  const loadSeqRef = useRef(0);
  const pendingExitRef = useRef<(() => void) | null>(null);
  const onAppStateChangedRef = useRef(onAppStateChanged);
  onAppStateChangedRef.current = onAppStateChanged;
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const clearErrors = () => {
    setPaydayError(null);
    setReminderOffsetDaysError(null);
    setDefaultSalaryError(null);
    setVariableBudgetError(null);
    setDailyCapAmountError(null);
    setExternalPaymentLabelError(null);
    setSweepLabelError(null);
    setSweepFixedAmountError(null);
    setSweepRatioError(null);
    setBannerError(null);
    setBannerReload(false);
  };

  const applyServerSettings = (settings: GetSettingsResponse) => {
    setPushEnabled(settings.pushEnabled);
    setPaydayText(String(settings.payday));
    setReminderOffsetDaysText(String(settings.reminderOffsetDays));
    setDefaultSalaryText(String(settings.defaultSalary));
    setVariableBudgetText(String(settings.variableBudget));
    setDailyCapAmountText(settings.dailyCapAmount === null ? "" : String(settings.dailyCapAmount));
    setExternalPaymentLabel(settings.externalPaymentLabel);
    setShortcutDefaultCategoryId(settings.shortcutDefaultCategoryId);
    setSweepRuleKind(settings.sweepRule.kind);
    switch (settings.sweepRule.kind) {
      case "savings_only":
        setSweepLabel("");
        setSweepFixedAmountText("");
        setSweepRatioText("");
        break;
      case "fixed":
        setSweepLabel(settings.sweepRule.label);
        setSweepFixedAmountText(String(settings.sweepRule.amount));
        setSweepRatioText("");
        break;
      case "ratio":
        setSweepLabel(settings.sweepRule.label);
        setSweepFixedAmountText("");
        setSweepRatioText(formatRatioPercent(settings.sweepRule.ratioBp).replace(/%$/u, ""));
        break;
    }
    setDirty(false);
    clearErrors();
  };

  const load = useRef(async () => {
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setPhase("loading");
    setLoadError(null);
    setUnavailableOverlay(null);
    const [settingsResult, categoriesResult] = await Promise.all([
      call(() => api.settings.$get(), GetSettingsResponse),
      call(() => api.categories.$get(), ListCategoriesResponse),
    ]);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (
      (settingsResult.kind === "failed" && settingsResult.error.type === "NotSetUp") ||
      (categoriesResult.kind === "failed" && categoriesResult.error.type === "NotSetUp")
    ) {
      await onNotSetUpRef.current();
      return;
    }
    if (settingsResult.kind !== "ok") {
      setLoadError(failureMessage(settingsResult) ?? "基本設定を読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    if (categoriesResult.kind !== "ok") {
      setLoadError(failureMessage(categoriesResult) ?? "カテゴリ一覧を読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    setActiveCategories(
      categoriesResult.value.categories
        .filter((category) => !category.archived)
        .map((category) => ({ id: category.id, name: category.name })),
    );
    applyServerSettings(settingsResult.value);
    setPhase("ready");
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

  const markDirty = () => {
    setDirty(true);
    setSavedNotice(null);
    setBannerError(null);
    setBannerReload(false);
  };

  const save = async (): Promise<boolean> => {
    clearErrors();

    const payday = parseDayOfMonth(paydayText);
    const offsetDays = parseOffsetDays(reminderOffsetDaysText);
    const defaultSalary = readBoundedYen(defaultSalaryText, 0);
    const variableBudget = readBoundedYen(variableBudgetText, 0);

    let dailyCapAmount: number | null = null;
    let dailyCapInvalid = false;
    if (dailyCapAmountText.trim() !== "") {
      const parsedCap = readBoundedYen(dailyCapAmountText, 0);
      if (parsedCap === null) {
        dailyCapInvalid = true;
      } else {
        dailyCapAmount = parsedCap;
      }
    }

    const trimmedExternalLabel = externalPaymentLabel.trim();
    const externalInvalid =
      trimmedExternalLabel === "" || trimmedExternalLabel.length > NAME_MAX_LENGTH;

    let sweepRule: SweepRule | null = null;
    let sweepLabelInvalid = false;
    let sweepFixedInvalid = false;
    let sweepRatioInvalid = false;

    const trimmedSweepLabel = sweepLabel.trim();
    switch (sweepRuleKind) {
      case "savings_only":
        sweepRule = { kind: "savings_only" };
        break;
      case "fixed": {
        sweepLabelInvalid = trimmedSweepLabel === "" || trimmedSweepLabel.length > NAME_MAX_LENGTH;
        const parsedFixed = readBoundedYen(sweepFixedAmountText, 1);
        sweepFixedInvalid = parsedFixed === null;
        if (!sweepLabelInvalid && parsedFixed !== null) {
          sweepRule = { kind: "fixed", label: trimmedSweepLabel, amount: parsedFixed };
        }
        break;
      }
      case "ratio": {
        sweepLabelInvalid = trimmedSweepLabel === "" || trimmedSweepLabel.length > NAME_MAX_LENGTH;
        const parsedRatio = parseRatioPercent(sweepRatioText);
        sweepRatioInvalid = !parsedRatio.ok;
        if (!sweepLabelInvalid && parsedRatio.ok) {
          sweepRule = { kind: "ratio", label: trimmedSweepLabel, ratioBp: parsedRatio.value };
        }
        break;
      }
    }

    if (payday === null) {
      setPaydayError("給料日は 1〜31 の整数で入れてください（例：25）。");
    }
    if (offsetDays === null) {
      setReminderOffsetDaysError("0〜27 の整数で入れてください（例：3）。");
    }
    if (defaultSalary === null) {
      setDefaultSalaryError("0 円以上 1 億円以下の整数で入れてください（例：250,000）。");
    }
    if (variableBudget === null) {
      setVariableBudgetError("0 円以上 1 億円以下の整数で入れてください（例：50,000）。");
    }
    if (dailyCapInvalid) {
      setDailyCapAmountError("0 円以上 1 億円以下の整数で入れてください（例：1,000）。");
    }
    if (externalInvalid) {
      setExternalPaymentLabelError(`1〜${NAME_MAX_LENGTH} 文字で入れてください（例：Suica）。`);
    }
    if (sweepLabelInvalid) {
      setSweepLabelError(`追加返済先の名称は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`);
    }
    if (sweepFixedInvalid) {
      setSweepFixedAmountError("1 円以上 1 億円以下の整数で入れてください（例：20,000）。");
    }
    if (sweepRatioInvalid) {
      setSweepRatioError("0〜100 の数（小数第 2 位まで）で入れてください（例：30）。");
    }

    if (
      payday === null ||
      offsetDays === null ||
      defaultSalary === null ||
      variableBudget === null ||
      dailyCapInvalid ||
      externalInvalid ||
      sweepRule === null
    ) {
      return false;
    }

    setSaving(true);
    setSavedNotice(null);
    const result = await call(
      () =>
        api.settings.$put({
          json: {
            payday,
            reminderOffsetDays: offsetDays,
            defaultSalary,
            variableBudget,
            dailyCapAmount,
            pushEnabled,
            externalPaymentLabel: trimmedExternalLabel,
            shortcutDefaultCategoryId,
            sweepRule,
          },
        }),
      UpdateSettingsResponse,
    );
    if (result.kind === "ok") {
      applyServerSettings(result.value);
      setSaving(false);
      setSavedNotice("基本設定を保存しました");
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

  const requestExit = (action: () => void) => {
    if (!dirty) {
      action();
      return;
    }
    pendingExitRef.current = action;
    setDiscardConfirmOpen(true);
  };

  const confirmDiscard = () => {
    const action = pendingExitRef.current;
    pendingExitRef.current = null;
    setDiscardConfirmOpen(false);
    action?.();
  };

  const cancelDiscard = () => {
    pendingExitRef.current = null;
    setDiscardConfirmOpen(false);
  };

  return {
    phase,
    loadError,
    unavailableOverlay,
    activeCategories,
    pushEnabled,
    paydayText,
    reminderOffsetDaysText,
    defaultSalaryText,
    variableBudgetText,
    dailyCapAmountText,
    externalPaymentLabel,
    shortcutDefaultCategoryId,
    sweepRuleKind,
    sweepLabel,
    sweepFixedAmountText,
    sweepRatioText,
    dirty,
    saving,
    bannerError,
    bannerReload,
    savedNotice,
    discardConfirmOpen,
    paydayError,
    reminderOffsetDaysError,
    defaultSalaryError,
    variableBudgetError,
    dailyCapAmountError,
    externalPaymentLabelError,
    sweepLabelError,
    sweepFixedAmountError,
    sweepRatioError,
    reload,
    retryFromUnavailable: () => setUnavailableOverlay(null),
    dismissSavedNotice: () => setSavedNotice(null),
    setPaydayText: (value: string) => {
      setPaydayText(value);
      setPaydayError(null);
      markDirty();
    },
    setReminderOffsetDaysText: (value: string) => {
      setReminderOffsetDaysText(value);
      setReminderOffsetDaysError(null);
      markDirty();
    },
    setDefaultSalaryText: (value: string) => {
      setDefaultSalaryText(value);
      setDefaultSalaryError(null);
      markDirty();
    },
    setVariableBudgetText: (value: string) => {
      setVariableBudgetText(value);
      setVariableBudgetError(null);
      markDirty();
    },
    setDailyCapAmountText: (value: string) => {
      setDailyCapAmountText(value);
      setDailyCapAmountError(null);
      markDirty();
    },
    setExternalPaymentLabel: (value: string) => {
      setExternalPaymentLabel(value);
      setExternalPaymentLabelError(null);
      markDirty();
    },
    setShortcutDefaultCategoryId: (value: number | null) => {
      setShortcutDefaultCategoryId(value);
      markDirty();
    },
    setSweepRuleKind: (kind: SweepRuleKindOption) => {
      setSweepRuleKind(kind);
      setSweepLabelError(null);
      setSweepFixedAmountError(null);
      setSweepRatioError(null);
      markDirty();
    },
    setSweepLabel: (value: string) => {
      setSweepLabel(value);
      setSweepLabelError(null);
      markDirty();
    },
    setSweepFixedAmountText: (value: string) => {
      setSweepFixedAmountText(value);
      setSweepFixedAmountError(null);
      markDirty();
    },
    setSweepRatioText: (value: string) => {
      setSweepRatioText(value);
      setSweepRatioError(null);
      markDirty();
    },
    save,
    requestExit,
    confirmDiscard,
    cancelDiscard,
  };
};
