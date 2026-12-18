// カード管理画面（/settings/cards）の状態と API 呼び出し（要件 §5.4、ui-design §5.2・§6.8）
import { useEffect, useRef, useState } from "react";
import {
  ACTIVE_CARDS_MAX,
  CARDS_MAX,
  type Card,
  ListCardsResponse,
  type UpdateCardsRequest,
  UpdateCardsResponse,
} from "../../../contract/card";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

export type CardDraftItem = {
  readonly key: string;
  readonly id: number | null;
  readonly wasArchived: boolean;
  readonly name: string;
};

export type CardEditorState = {
  readonly mode: "add" | "edit";
  readonly targetKey: string | null;
  readonly name: string;
  readonly nameError: string | null;
};

const toDraftItem = (card: Card): CardDraftItem => ({
  key: `existing-${card.id}`,
  id: card.id,
  wasArchived: card.archived,
  name: card.name,
});

const toRequestItem = (
  item: CardDraftItem,
  archived: boolean,
): UpdateCardsRequest["cards"][number] => ({
  id: item.id,
  name: item.name,
  archived,
});

const moveItem = (
  items: readonly CardDraftItem[],
  key: string,
  direction: -1 | 1,
): readonly CardDraftItem[] => {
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

export const useCardSettings = ({ onNotSetUp }: { readonly onNotSetUp: () => Promise<void> }) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [activeItems, setActiveItems] = useState<readonly CardDraftItem[]>([]);
  const [archivedItems, setArchivedItems] = useState<readonly CardDraftItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [editor, setEditor] = useState<CardEditorState | null>(null);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);

  const nextNewKeySeq = useRef(0);
  const loadSeqRef = useRef(0);
  const pendingExitRef = useRef<(() => void) | null>(null);
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const applyServerList = (list: readonly Card[]) => {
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
    const result = await call(() => api.cards.$get(), ListCardsResponse);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (result.kind === "ok") {
      applyServerList(result.value.cards);
      setPhase("ready");
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "transition" && action.to === "/setup") {
      await onNotSetUpRef.current();
      return;
    }
    setLoadError(failureMessage(result) ?? "カードを読み込めませんでした。");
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

  const canAddActive = activeItems.length < ACTIVE_CARDS_MAX;

  const openAdd = () => {
    if (activeItems.length >= ACTIVE_CARDS_MAX) {
      return;
    }
    setSavedNotice(null);
    setEditor({
      mode: "add",
      targetKey: null,
      name: "",
      nameError: null,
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
      nameError: null,
    });
  };

  const closeEditor = () => setEditor(null);

  const updateEditor = (patch: Partial<CardEditorState>) => {
    setEditor((current) => (current === null ? null : { ...current, ...patch }));
  };

  const applyEditor = (): boolean => {
    if (editor === null) {
      return false;
    }
    const trimmedName = editor.name.trim();
    let nameError: string | null = null;
    if (trimmedName === "" || trimmedName.length > NAME_MAX_LENGTH) {
      nameError = `カード名は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`;
    } else if (
      activeItems.some((item) => item.key !== editor.targetKey && item.name === trimmedName)
    ) {
      nameError = `「${trimmedName}」は同じ名前のカードがあります。`;
    } else if (
      archivedItems.some((item) => item.key !== editor.targetKey && item.name === trimmedName)
    ) {
      nameError = `「${trimmedName}」はアーカイブ済みカードと同じ名前です。別の名前にするか、アーカイブ済みから復元してください。`;
    } else if (editor.mode === "add" && activeItems.length >= ACTIVE_CARDS_MAX) {
      nameError = `使用中のカードは ${ACTIVE_CARDS_MAX} 枚までです。`;
    }

    if (nameError !== null) {
      updateEditor({ nameError });
      return false;
    }

    if (editor.mode === "edit" && editor.targetKey !== null) {
      setActiveItems((items) =>
        items.map((item) =>
          item.key === editor.targetKey ? { ...item, name: trimmedName } : item,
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
    if (activeItems.length >= ACTIVE_CARDS_MAX) {
      setBannerError(
        `使用中のカードは最大 ${ACTIVE_CARDS_MAX} 枚までです。復元するには使用中のカードをアーカイブしてください。`,
      );
      setBannerReload(false);
      return;
    }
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
    if (activeItems.length > ACTIVE_CARDS_MAX) {
      setBannerError(`使用中のカードは最大 ${ACTIVE_CARDS_MAX} 枚までです。`);
      setBannerReload(false);
      return false;
    }

    // すでにサーバー上でアーカイブ済みのカードは変更していなければ送らず、上限枠を圧迫しない（contract/card.ts）
    const newlyArchived = archivedItems.filter((item) => item.id !== null && !item.wasArchived);
    const payload = [
      ...activeItems.map((item) => toRequestItem(item, false)),
      ...newlyArchived.map((item) => toRequestItem(item, true)),
    ];
    if (payload.length > CARDS_MAX) {
      setBannerError(`一度に保存できるカードは ${CARDS_MAX} 枚までです。`);
      setBannerReload(false);
      return false;
    }

    setSaving(true);
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);
    const result = await call(
      () => api.cards.$put({ json: { cards: payload } }),
      UpdateCardsResponse,
    );
    if (result.kind === "ok") {
      applyServerList(result.value.cards);
      setSaving(false);
      setSavedNotice("カードを保存しました");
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
    activeItems,
    archivedItems,
    activeLimit: ACTIVE_CARDS_MAX,
    canAddActive,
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
