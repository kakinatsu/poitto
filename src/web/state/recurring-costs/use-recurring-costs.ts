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
import { parseDayOfMonth } from "../../format/date";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

export type CostGroupOption = CostGroup;
export type RecurringCostKindOption = RecurringCostKind;

export type RecurringCostDraftItem = {
  readonly key: string;
  readonly id: number | null;
  readonly wasArchived: boolean;
  readonly name: string;
  readonly costGroup: CostGroupOption;
  readonly chargeDay: number;
  readonly kind: RecurringCostKindOption;
  readonly amount: number;
  readonly annualAmount: number;
  readonly renewalMonth: number;
  /** サーバーから受け取った年払い月割り積立額。新規追加や年額変更後は null（画面で計算しない：ui-design §7.2） */
  readonly installment: number | null;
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
  readonly annualAmountText: string;
  readonly renewalMonth: number;
  readonly referenceAmountText: string;
  readonly originalAnnualAmount: number | null;
  readonly originalInstallment: number | null;
  readonly nameError: string | null;
  readonly chargeDayError: string | null;
  readonly amountError: string | null;
  readonly annualAmountError: string | null;
  readonly renewalMonthError: string | null;
  readonly referenceAmountError: string | null;
};

const toDraftItem = (cost: RecurringCost): RecurringCostDraftItem => {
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
        annualAmount: 0,
        renewalMonth: 1,
        installment: null,
        referenceAmount: null,
      };
    case "annual_reserve":
      return {
        ...base,
        kind: "annual_reserve",
        amount: 0,
        annualAmount: cost.annualAmount,
        renewalMonth: cost.renewalMonth,
        installment: cost.installment,
        referenceAmount: null,
      };
    case "variable":
    case "occasional":
      return {
        ...base,
        kind: cost.kind,
        amount: 0,
        annualAmount: 0,
        renewalMonth: 1,
        installment: null,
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
        annualAmount: item.annualAmount,
        renewalMonth: item.renewalMonth,
      };
    case "variable":
      return { ...common, kind: "variable", referenceAmount: item.referenceAmount };
    case "occasional":
      return { ...common, kind: "occasional", referenceAmount: item.referenceAmount };
  }
};

const moveItem = (
  items: readonly RecurringCostDraftItem[],
  key: string,
  direction: -1 | 1,
): readonly RecurringCostDraftItem[] => {
  const index = items.findIndex((item) => item.key === key);
  const targetIndex = index + direction;
  if (index < 0 || targetIndex < 0 || targetIndex >= items.length) {
    return items;
  }
  const current = items[index];
  const target = items[targetIndex];
  if (current === undefined || target === undefined) {
    return items;
  }
  return items.map((item, i) => (i === index ? target : i === targetIndex ? current : item));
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

  const [activeItems, setActiveItems] = useState<readonly RecurringCostDraftItem[]>([]);
  const [archivedItems, setArchivedItems] = useState<readonly RecurringCostDraftItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [editor, setEditor] = useState<RecurringCostEditorState | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  const nextNewKeySeq = useRef(0);
  const loadSeqRef = useRef(0);
  const pendingExitRef = useRef<(() => void) | null>(null);
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const applyServerList = (list: readonly RecurringCost[]) => {
    const drafts = list.map(toDraftItem);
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
      applyServerList(result.value.recurringCosts);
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
      annualAmountText: "",
      renewalMonth: 1,
      referenceAmountText: "",
      originalAnnualAmount: null,
      originalInstallment: null,
      nameError: null,
      chargeDayError: null,
      amountError: null,
      annualAmountError: null,
      renewalMonthError: null,
      referenceAmountError: null,
    });
  };

  const openEdit = (key: string) => {
    const item = activeItems.find((entry) => entry.key === key);
    if (item === undefined) {
      return;
    }
    setSavedNotice(null);
    setEditor({
      mode: "edit",
      targetKey: item.key,
      name: item.name,
      costGroup: item.costGroup,
      chargeDayText: String(item.chargeDay),
      kind: item.kind,
      amountText: item.kind === "fixed" ? String(item.amount) : "",
      annualAmountText: item.kind === "annual_reserve" ? String(item.annualAmount) : "",
      renewalMonth: item.kind === "annual_reserve" ? item.renewalMonth : 1,
      referenceAmountText:
        (item.kind === "variable" || item.kind === "occasional") && item.referenceAmount !== null
          ? String(item.referenceAmount)
          : "",
      originalAnnualAmount: item.kind === "annual_reserve" ? item.annualAmount : null,
      originalInstallment: item.kind === "annual_reserve" ? item.installment : null,
      nameError: null,
      chargeDayError: null,
      amountError: null,
      annualAmountError: null,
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
    const parsedChargeDay = parseDayOfMonth(editor.chargeDayText);
    const chargeDayError =
      parsedChargeDay === null ? "引き落とし日は 1〜31 の整数で入れてください（例：27）。" : null;

    let amountError: string | null = null;
    let annualAmountError: string | null = null;
    let renewalMonthError: string | null = null;
    let referenceAmountError: string | null = null;

    let amount = 0;
    let annualAmount = 0;
    let renewalMonth = 1;
    let installment: number | null = null;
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
        const parsedAnnual = readBoundedYen(editor.annualAmountText, 1);
        if (parsedAnnual === null) {
          annualAmountError = "年額は 1 円以上 1 億円以下の整数で入れてください（例：12,000）。";
        } else {
          annualAmount = parsedAnnual;
          installment =
            editor.originalAnnualAmount !== null && editor.originalAnnualAmount === annualAmount
              ? editor.originalInstallment
              : null;
        }
        if (
          !Number.isInteger(editor.renewalMonth) ||
          editor.renewalMonth < 1 ||
          editor.renewalMonth > 12
        ) {
          renewalMonthError = "更新月は 1〜12 月から選んでください。";
        } else {
          renewalMonth = editor.renewalMonth;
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
      parsedChargeDay === null ||
      chargeDayError !== null ||
      amountError !== null ||
      annualAmountError !== null ||
      renewalMonthError !== null ||
      referenceAmountError !== null
    ) {
      updateEditor({
        nameError,
        chargeDayError,
        amountError,
        annualAmountError,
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
                chargeDay: parsedChargeDay,
                kind: editor.kind,
                amount,
                annualAmount,
                renewalMonth,
                installment,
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
          chargeDay: parsedChargeDay,
          kind: editor.kind,
          amount,
          annualAmount,
          renewalMonth,
          installment,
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
      applyServerList(result.value.recurringCosts);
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
    activeItems,
    archivedItems,
    dirty,
    saving,
    bannerError,
    bannerReload,
    savedNotice,
    editor,
    discardConfirmOpen,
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
        annualAmountError: null,
        renewalMonthError: null,
        referenceAmountError: null,
      }),
    setEditorAmountText: (amountText: string) => updateEditor({ amountText, amountError: null }),
    setEditorAnnualAmountText: (annualAmountText: string) =>
      updateEditor({ annualAmountText, annualAmountError: null }),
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
    requestExit,
    confirmDiscard,
    cancelDiscard,
  };
};
