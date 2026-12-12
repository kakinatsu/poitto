// カテゴリ管理画面（/settings/categories）の状態と API 呼び出し（要件 §5.4、ui-design §5.2・§6.8）
import { useEffect, useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import {
  CATEGORIES_MAX,
  type Category,
  ListCategoriesResponse,
  type UpdateCategoriesRequest,
  UpdateCategoriesResponse,
} from "../../../contract/category";
import type { PaymentKind } from "../../../contract/payment-kind";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

export type CategoryDraftItem = {
  readonly key: string;
  readonly id: number | null;
  readonly wasArchived: boolean;
  readonly name: string;
  readonly defaultPaymentKind: PaymentKind;
  readonly cycleLimit: number | null;
  readonly countsTowardDailyCap: boolean;
};

export type CategoryEditorState = {
  readonly mode: "add" | "edit";
  readonly targetKey: string | null;
  readonly name: string;
  readonly defaultPaymentKind: PaymentKind;
  readonly cycleLimitText: string;
  readonly countsTowardDailyCap: boolean;
  readonly nameError: string | null;
  readonly cycleLimitError: string | null;
};

const toDraftItem = (category: Category): CategoryDraftItem => ({
  key: `existing-${category.id}`,
  id: category.id,
  wasArchived: category.archived,
  name: category.name,
  defaultPaymentKind: category.defaultPaymentKind,
  cycleLimit: category.cycleLimit,
  countsTowardDailyCap: category.countsTowardDailyCap,
});

const toRequestItem = (
  item: CategoryDraftItem,
  archived: boolean,
): UpdateCategoriesRequest["categories"][number] => ({
  id: item.id,
  name: item.name,
  defaultPaymentKind: item.defaultPaymentKind,
  cycleLimit: item.cycleLimit,
  countsTowardDailyCap: item.countsTowardDailyCap,
  archived,
});

const moveItem = (
  items: readonly CategoryDraftItem[],
  key: string,
  direction: -1 | 1,
): readonly CategoryDraftItem[] => {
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

export const useCategorySettings = ({
  onAppStateChanged,
  onNotSetUp,
}: {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNotSetUp: () => Promise<void>;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [activeItems, setActiveItems] = useState<readonly CategoryDraftItem[]>([]);
  const [archivedItems, setArchivedItems] = useState<readonly CategoryDraftItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [editor, setEditor] = useState<CategoryEditorState | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  const nextNewKeySeq = useRef(0);
  const loadSeqRef = useRef(0);
  const pendingExitRef = useRef<(() => void) | null>(null);
  const onAppStateChangedRef = useRef(onAppStateChanged);
  onAppStateChangedRef.current = onAppStateChanged;
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const applyServerList = (list: readonly Category[]) => {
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
    const result = await call(() => api.categories.$get(), ListCategoriesResponse);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (result.kind === "ok") {
      applyServerList(result.value.categories);
      setPhase("ready");
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "transition" && action.to === "/setup") {
      await onNotSetUpRef.current();
      return;
    }
    setLoadError(failureMessage(result) ?? "カテゴリを読み込めませんでした。");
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
      defaultPaymentKind: "debit",
      cycleLimitText: "",
      countsTowardDailyCap: false,
      nameError: null,
      cycleLimitError: null,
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
      defaultPaymentKind: item.defaultPaymentKind,
      cycleLimitText: item.cycleLimit === null ? "" : String(item.cycleLimit),
      countsTowardDailyCap: item.countsTowardDailyCap,
      nameError: null,
      cycleLimitError: null,
    });
  };

  const closeEditor = () => setEditor(null);

  const updateEditor = (patch: Partial<CategoryEditorState>) => {
    setEditor((current) => (current === null ? null : { ...current, ...patch }));
  };

  const applyEditor = (): boolean => {
    if (editor === null) {
      return false;
    }
    const trimmedName = editor.name.trim();
    let nameError: string | null = null;
    if (trimmedName === "" || trimmedName.length > NAME_MAX_LENGTH) {
      nameError = `項目名は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`;
    } else if (
      activeItems.some((item) => item.key !== editor.targetKey && item.name === trimmedName)
    ) {
      nameError = `「${trimmedName}」は同じ名前のカテゴリがあります。`;
    } else if (
      archivedItems.some((item) => item.key !== editor.targetKey && item.name === trimmedName)
    ) {
      nameError = `「${trimmedName}」はアーカイブ済みカテゴリと同じ名前です。別の名前にするか、アーカイブ済みから復元してください。`;
    }

    let cycleLimit: number | null = null;
    let cycleLimitError: string | null = null;
    if (editor.cycleLimitText.trim() !== "") {
      const parsed = parseYen(editor.cycleLimitText);
      if (!parsed.ok || parsed.value > INPUT_AMOUNT_LIMIT) {
        cycleLimitError = "0 円以上 1 億円以下の整数で入れてください（例：10,000）。";
      } else {
        cycleLimit = parsed.value;
      }
    }

    if (nameError !== null || cycleLimitError !== null) {
      updateEditor({ nameError, cycleLimitError });
      return false;
    }

    if (editor.mode === "edit" && editor.targetKey !== null) {
      setActiveItems((items) =>
        items.map((item) =>
          item.key === editor.targetKey
            ? {
                ...item,
                name: trimmedName,
                defaultPaymentKind: editor.defaultPaymentKind,
                cycleLimit,
                countsTowardDailyCap: editor.countsTowardDailyCap,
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
          defaultPaymentKind: editor.defaultPaymentKind,
          cycleLimit,
          countsTowardDailyCap: editor.countsTowardDailyCap,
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
    // すでにサーバー上でアーカイブ済みの項目は変更していなければ送らず、上限枠を圧迫しない（contract/category.ts）
    const newlyArchived = archivedItems.filter((item) => item.id !== null && !item.wasArchived);
    const payload = [
      ...activeItems.map((item) => toRequestItem(item, false)),
      ...newlyArchived.map((item) => toRequestItem(item, true)),
    ];
    if (payload.length > CATEGORIES_MAX) {
      setBannerError(`一度に保存できるカテゴリは ${CATEGORIES_MAX} 件までです。`);
      setBannerReload(false);
      return false;
    }

    setSaving(true);
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);
    const result = await call(
      () => api.categories.$put({ json: { categories: payload } }),
      UpdateCategoriesResponse,
    );
    if (result.kind === "ok") {
      applyServerList(result.value.categories);
      setSaving(false);
      setSavedNotice("カテゴリを保存しました");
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
    setEditorPaymentKind: (defaultPaymentKind: PaymentKind) => updateEditor({ defaultPaymentKind }),
    setEditorCycleLimitText: (cycleLimitText: string) =>
      updateEditor({ cycleLimitText, cycleLimitError: null }),
    setEditorCountsTowardDailyCap: (countsTowardDailyCap: boolean) =>
      updateEditor({ countsTowardDailyCap }),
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
