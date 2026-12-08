// セットアップ直後のカテゴリの登録（要件 §5.9「カテゴリの登録へ案内する」、§5.4）
import { useState } from "react";
import { UpdateCategoriesResponse } from "../../../contract/category";
import type { PaymentKind } from "../../../contract/payment-kind";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

export type CategoryDraft = {
  readonly name: string;
  readonly paymentKind: PaymentKind;
  readonly selected: boolean;
};

/**
 * 最初に出す候補（要件 §2 の例）。迷わず始められるよう、すべて選んだ状態で出す。
 * 平日の昼ごはんと交通費は、Suica などで払うことが多いので外部払いにしておく
 */
const SUGGESTIONS: readonly CategoryDraft[] = [
  { name: "食費", paymentKind: "debit", selected: true },
  { name: "平日の昼ごはん", paymentKind: "external", selected: true },
  { name: "外食", paymentKind: "debit", selected: true },
  { name: "日用品", paymentKind: "debit", selected: true },
  { name: "交際", paymentKind: "debit", selected: true },
  { name: "交通費", paymentKind: "external", selected: true },
  { name: "予備", paymentKind: "debit", selected: true },
];

export const useCategorySetup = (onDone: () => Promise<void>) => {
  const [drafts, setDrafts] = useState<readonly CategoryDraft[]>(SUGGESTIONS);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (index: number, patch: Partial<CategoryDraft>) => {
    setDrafts(drafts.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)));
    setError(null);
  };

  const add = () => {
    const name = newName.trim();
    if (name === "" || name.length > NAME_MAX_LENGTH) {
      setError(`名前は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`);
      return;
    }
    if (drafts.some((draft) => draft.name === name)) {
      setError(`「${name}」はもう一覧にあります。`);
      return;
    }
    setDrafts([...drafts, { name, paymentKind: "debit", selected: true }]);
    setNewName("");
    setError(null);
  };

  const submit = async () => {
    const chosen = drafts.filter((draft) => draft.selected);
    if (chosen.length === 0) {
      setError("支出を記録するには、カテゴリが 1 つ以上要ります。");
      return;
    }
    setSubmitting(true);
    const result = await call(
      () =>
        api.categories.$put({
          json: {
            categories: chosen.map((draft) => ({
              id: null,
              name: draft.name,
              defaultPaymentKind: draft.paymentKind,
              cycleLimit: null,
              countsTowardDailyCap: false,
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
    setSubmitting(false);
    setError(failureMessage(result));
  };

  return {
    drafts,
    newName,
    error,
    submitting,
    toggle: (index: number) => update(index, { selected: !drafts[index]?.selected }),
    setPaymentKind: (index: number, paymentKind: PaymentKind) => update(index, { paymentKind }),
    setNewName,
    add,
    submit,
  };
};
