// セットアップ直後のカテゴリの登録（要件 §5.9「カテゴリの登録へ案内する」、§5.4、ui-design §5.2・§6.1）
import { useState } from "react";
import { CATEGORIES_MAX, UpdateCategoriesResponse } from "../../../contract/category";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

export type BudgetBoxOption = {
  readonly id: number;
  readonly kind: "weekday" | "period";
  readonly name: string;
};

export type CategoryDraft = {
  readonly name: string;
  readonly budgetBoxId: number;
  readonly selected: boolean;
};

/** 最初に出す候補 7 件（要件 §4 の例・ui-design §6.1）。昼ごはんのみ平日型の枠、他は期間型の枠を初期設定する */
const SUGGESTED_NAMES = ["昼ごはん", "食費", "外食", "日用品", "交際", "交通費", "予備"] as const;

const buildInitialDrafts = (weekdayBoxId: number, periodBoxId: number): readonly CategoryDraft[] =>
  SUGGESTED_NAMES.map((name) => ({
    name,
    budgetBoxId: name === "昼ごはん" ? weekdayBoxId : periodBoxId,
    selected: true,
  }));

export const useCategorySetup = (
  budgetBoxes: readonly BudgetBoxOption[],
  onDone: () => Promise<void>,
  onNotSetUp: () => Promise<void>,
) => {
  const weekdayBoxId =
    budgetBoxes.find((box) => box.kind === "weekday")?.id ?? budgetBoxes[0]?.id ?? 1;
  const periodBoxId =
    budgetBoxes.find((box) => box.kind === "period")?.id ?? budgetBoxes[0]?.id ?? 1;

  const [drafts, setDrafts] = useState<readonly CategoryDraft[]>(() =>
    buildInitialDrafts(weekdayBoxId, periodBoxId),
  );
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerReload, setBannerReload] = useState(false);
  const [unavailableError, setUnavailableError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (index: number, patch: Partial<CategoryDraft>) => {
    setDrafts(drafts.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)));
    setBannerError(null);
    setBannerReload(false);
  };

  const add = () => {
    const name = newName.trim();
    if (name === "" || name.length > NAME_MAX_LENGTH) {
      setAddError(`名前は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`);
      return;
    }
    if (drafts.some((draft) => draft.name === name)) {
      setAddError(`「${name}」はもう一覧にあります。`);
      return;
    }
    if (drafts.length >= CATEGORIES_MAX) {
      setAddError(`カテゴリは一度に ${CATEGORIES_MAX} 件まで追加できます。`);
      return;
    }
    setDrafts([...drafts, { name, budgetBoxId: periodBoxId, selected: true }]);
    setNewName("");
    setAddError(null);
    setBannerError(null);
    setBannerReload(false);
  };

  const submit = async () => {
    const chosen = drafts.filter((draft) => draft.selected);
    if (chosen.length === 0) {
      setBannerError("支出を記録するには、カテゴリが 1 つ以上要ります。");
      setBannerReload(false);
      return;
    }
    if (chosen.length > CATEGORIES_MAX) {
      setBannerError(`一度に登録できるカテゴリは ${CATEGORIES_MAX} 件までです。`);
      setBannerReload(false);
      return;
    }
    setSubmitting(true);
    setBannerError(null);
    setBannerReload(false);
    setUnavailableError(null);
    const result = await call(
      () =>
        api.categories.$put({
          json: {
            categories: chosen.map((draft) => ({
              id: null,
              name: draft.name,
              budgetBoxId: draft.budgetBoxId,
              archived: false,
            })),
          },
        }),
      UpdateCategoriesResponse,
    );
    if (result.kind === "ok") {
      // 一覧の読み直しが終わって画面が切り替わるまで、送信中のまま入力を止めておく
      await onDone();
      return;
    }
    const action = classifyFailure(result);
    switch (action.pattern) {
      case "transition":
        if (action.to === "/setup") {
          await onNotSetUp();
          return;
        }
        setSubmitting(false);
        setBannerError(failureMessage(result));
        setBannerReload(false);
        return;
      case "unavailable":
        setSubmitting(false);
        setUnavailableError(action.message);
        return;
      case "banner":
        setSubmitting(false);
        setBannerError(action.message);
        setBannerReload(action.reloadRecommended);
        return;
      case "inline":
      case "blocking_list":
      case "confirm":
        setSubmitting(false);
        setBannerError(failureMessage(result));
        setBannerReload(false);
        return;
    }
  };

  const retry = async () => {
    setUnavailableError(null);
    await submit();
  };

  return {
    drafts,
    newName,
    addError,
    bannerError,
    bannerReload,
    unavailableError,
    submitting,
    toggle: (index: number) => update(index, { selected: !drafts[index]?.selected }),
    setBudgetBoxId: (index: number, budgetBoxId: number) => update(index, { budgetBoxId }),
    setNewName: (text: string) => {
      setNewName(text);
      setAddError(null);
    },
    add,
    submit,
    retry,
  };
};
