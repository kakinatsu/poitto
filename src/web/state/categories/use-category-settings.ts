// カテゴリ管理画面（/settings/categories）の状態と API 呼び出し（要件 §5.4、ui-design §5.2・§6.8）
import { useEffect, useRef, useState } from "react";
import { type BudgetBox, ListBudgetBoxesResponse } from "../../../contract/budget-box";
import {
  CATEGORIES_MAX,
  type Category,
  ListCategoriesResponse,
  type UpdateCategoriesRequest,
  UpdateCategoriesResponse,
} from "../../../contract/category";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

export type CategoryBudgetBoxOption = {
  readonly id: number;
  readonly name: string;
  readonly kind: BudgetBox["kind"];
};

export type CategoryDraftItem = {
  readonly key: string;
  readonly id: number | null;
  readonly wasArchived: boolean;
  readonly name: string;
  readonly budgetBoxId: number;
};

export type CategoryEditorState = {
  readonly mode: "add" | "edit";
  readonly targetKey: string | null;
  readonly name: string;
  readonly budgetBoxId: number | null;
  readonly nameError: string | null;
  readonly budgetBoxError: string | null;
};

const toDraftItem = (category: Category): CategoryDraftItem => ({
  key: `existing-${category.id}`,
  id: category.id,
  wasArchived: category.archived,
  name: category.name,
  budgetBoxId: category.budgetBoxId,
});

const toRequestItem = (
  item: CategoryDraftItem,
  archived: boolean,
): UpdateCategoriesRequest["categories"][number] => ({
  id: item.id,
  name: item.name,
  budgetBoxId: item.budgetBoxId,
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

  const [budgetBoxes, setBudgetBoxes] = useState<readonly CategoryBudgetBoxOption[]>([]);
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
    const [categoriesResult, budgetBoxesResult] = await Promise.all([
      call(() => api.categories.$get(), ListCategoriesResponse),
      call(() => api["budget-boxes"].$get(), ListBudgetBoxesResponse),
    ]);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (
      (categoriesResult.kind === "failed" && categoriesResult.error.type === "NotSetUp") ||
      (budgetBoxesResult.kind === "failed" && budgetBoxesResult.error.type === "NotSetUp")
    ) {
      await onNotSetUpRef.current();
      return;
    }
    if (categoriesResult.kind !== "ok") {
      setLoadError(failureMessage(categoriesResult) ?? "カテゴリを読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    if (budgetBoxesResult.kind !== "ok") {
      setLoadError(failureMessage(budgetBoxesResult) ?? "予算の枠を読み込めませんでした。");
      setPhase("unavailable");
      return;
    }
    setBudgetBoxes(
      budgetBoxesResult.value.budgetBoxes.map((box) => ({
        id: box.id,
        name: box.name,
        kind: box.kind,
      })),
    );
    applyServerList(categoriesResult.value.categories);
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

  const openAdd = () => {
    const defaultBoxId =
      budgetBoxes.find((box) => box.kind === "period")?.id ?? budgetBoxes[0]?.id ?? null;
    setSavedNotice(null);
    setEditor({
      mode: "add",
      targetKey: null,
      name: "",
      budgetBoxId: defaultBoxId,
      nameError: null,
      budgetBoxError: null,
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
      budgetBoxId: item.budgetBoxId,
      nameError: null,
      budgetBoxError: null,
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

    const validBudgetBoxId =
      editor.budgetBoxId !== null && budgetBoxes.some((box) => box.id === editor.budgetBoxId)
        ? editor.budgetBoxId
        : null;
    const budgetBoxError = validBudgetBoxId === null ? "属する予算の枠を選んでください。" : null;

    if (nameError !== null || validBudgetBoxId === null) {
      updateEditor({ nameError, budgetBoxError });
      return false;
    }

    if (editor.mode === "edit" && editor.targetKey !== null) {
      setActiveItems((items) =>
        items.map((item) =>
          item.key === editor.targetKey
            ? {
                ...item,
                name: trimmedName,
                budgetBoxId: validBudgetBoxId,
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
          budgetBoxId: validBudgetBoxId,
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
    budgetBoxes,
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
    setEditorBudgetBoxId: (budgetBoxId: number) =>
      updateEditor({ budgetBoxId, budgetBoxError: null }),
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
