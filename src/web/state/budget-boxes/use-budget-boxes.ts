// 予算の枠画面（/settings/budget-boxes）の状態と API 呼び出し（要件 §5.4、ui-design §5.2・§6.8、Issue #192）
// 額の編集は「1か月の計画」画面に移したため、この画面は名前だけを編集し、保存時に読み込んだ額をそのまま送る。
import { useEffect, useRef, useState } from "react";
import {
  BUDGET_BOXES_MAX,
  type BudgetBox,
  ListBudgetBoxesResponse,
  UpdateBudgetBoxesResponse,
} from "../../../contract/budget-box";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import { useDiscardConfirm } from "../use-discard-confirm";

export type BudgetBoxDraftItem = {
  readonly id: number;
  readonly kind: BudgetBox["kind"];
  readonly originalName: string;
  readonly name: string;
  /** PUT /api/budget-boxes へそのまま送り返す保存済みの額 */
  readonly amount: number;
  readonly nameError: string | null;
};

const toDraftItem = (box: BudgetBox): BudgetBoxDraftItem => {
  switch (box.kind) {
    case "weekday":
      return {
        id: box.id,
        kind: "weekday",
        originalName: box.name,
        name: box.name,
        amount: box.dailyAmount,
        nameError: null,
      };
    case "period":
      return {
        id: box.id,
        kind: "period",
        originalName: box.name,
        name: box.name,
        amount: box.cycleAmount,
        nameError: null,
      };
  }
};

export const useBudgetBoxes = ({
  onAppStateChanged,
  onNotSetUp,
}: {
  readonly onAppStateChanged: () => Promise<void>;
  readonly onNotSetUp: () => Promise<void>;
}) => {
  const [phase, setPhase] = useState<"loading" | "ready" | "unavailable">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [unavailableOverlay, setUnavailableOverlay] = useState<string | null>(null);

  const [items, setItems] = useState<readonly BudgetBoxDraftItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const discard = useDiscardConfirm(dirty);

  const loadSeqRef = useRef(0);
  const onAppStateChangedRef = useRef(onAppStateChanged);
  onAppStateChangedRef.current = onAppStateChanged;
  const onNotSetUpRef = useRef(onNotSetUp);
  onNotSetUpRef.current = onNotSetUp;

  const applyServerList = (boxes: readonly BudgetBox[]) => {
    setItems(boxes.map(toDraftItem));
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
    const result = await call(() => api["budget-boxes"].$get(), ListBudgetBoxesResponse);
    if (loadSeqRef.current !== seq) {
      return;
    }
    if (result.kind === "ok") {
      applyServerList(result.value.budgetBoxes);
      setPhase("ready");
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "transition" && action.to === "/setup") {
      await onNotSetUpRef.current();
      return;
    }
    setLoadError(failureMessage(result) ?? "予算の枠を読み込めませんでした。");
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

  const setBoxName = (id: number, name: string) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, name, nameError: null } : item)),
    );
    setDirty(true);
    setSavedNotice(null);
    setBannerError(null);
    setBannerReload(false);
  };

  const save = async (): Promise<boolean> => {
    setBannerError(null);
    setBannerReload(false);
    setSavedNotice(null);

    if (items.length === 0) {
      setBannerError("予算の枠がありません。ページを再読み込みしてください。");
      setBannerReload(true);
      return false;
    }
    if (items.length > BUDGET_BOXES_MAX) {
      setBannerError(`一度に保存できる予算の枠は ${BUDGET_BOXES_MAX} 件までです。`);
      return false;
    }

    const trimmedNames = items.map((item) => item.name.trim());
    const validated = items.map((item, index) => {
      const trimmedName = trimmedNames[index] ?? "";
      let nameError: string | null = null;
      if (trimmedName === "" || trimmedName.length > NAME_MAX_LENGTH) {
        nameError = `枠の名前は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`;
      } else if (
        trimmedNames.some((other, otherIndex) => otherIndex !== index && other === trimmedName)
      ) {
        nameError = "ほかの枠と同じ名前は使えません。別の名前にしてください。";
      }

      return {
        item: { ...item, nameError },
        payload:
          nameError === null ? { id: item.id, name: trimmedName, amount: item.amount } : null,
      };
    });

    setItems(validated.map((entry) => entry.item));
    const payload = validated.flatMap((entry) => (entry.payload === null ? [] : [entry.payload]));
    if (payload.length !== items.length) {
      return false;
    }

    setSaving(true);
    const result = await call(
      () => api["budget-boxes"].$put({ json: { budgetBoxes: payload } }),
      UpdateBudgetBoxesResponse,
    );
    if (result.kind === "ok") {
      applyServerList(result.value.budgetBoxes);
      setSaving(false);
      setSavedNotice("予算の枠を保存しました");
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

  return {
    phase,
    loadError,
    unavailableOverlay,
    items,
    dirty,
    saving,
    bannerError,
    bannerReload,
    savedNotice,
    reload,
    retryFromUnavailable: () => setUnavailableOverlay(null),
    dismissSavedNotice: () => setSavedNotice(null),
    setBoxName,
    save,
    ...discard,
  };
};
