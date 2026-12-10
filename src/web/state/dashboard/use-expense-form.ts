// 支出の記録（要件 §5.2）。金額とカテゴリだけで記録できる。支払方法はカテゴリの既定、日付は今日になる
import { useEffect, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { RecordExpenseResponse } from "../../../contract/expense";
import type { PaymentKind } from "../../../contract/payment-kind";
import { MEMO_MAX_LENGTH } from "../../../contract/text";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";
import type { ActiveCategory } from "../session/use-app-state";

export type RecordedExpense = { readonly amount: number; readonly categoryName: string };

export const useExpenseForm = (
  categories: readonly ActiveCategory[],
  today: string,
  onRecorded: () => Promise<void>,
) => {
  const [amountText, setAmountText] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 0);
  /** null はカテゴリの既定に従う。利用者が切り替えたときだけ値が入る */
  const [paymentOverride, setPaymentOverride] = useState<PaymentKind | null>(null);
  const [occurredOn, setOccurredOn] = useState(today);
  const [memo, setMemo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [recorded, setRecorded] = useState<RecordedExpense | null>(null);

  useEffect(() => {
    if (recorded === null) return;
    const timer = window.setTimeout(() => setRecorded(null), 5000);
    return () => window.clearTimeout(timer);
  }, [recorded]);

  // 一覧が変わって選んでいたカテゴリが無くなったときは、先頭に戻す
  const category = categories.find((c) => c.id === categoryId) ?? categories[0];
  const paymentKind = paymentOverride ?? category?.defaultPaymentKind ?? "debit";

  const selectCategory = (id: number) => {
    setCategoryId(id);
    setPaymentOverride(null);
    setError(null);
  };

  const submit = async () => {
    const parsed = parseYen(amountText);
    if (!parsed.ok || parsed.value < 1 || parsed.value > INPUT_AMOUNT_LIMIT) {
      setError("金額は 1 円以上 1 億円以下の整数で入れてください（例：1,200）。");
      return;
    }
    if (category === undefined) {
      setError("カテゴリを選んでください。");
      return;
    }
    if (memo.trim().length > MEMO_MAX_LENGTH) {
      setError(`メモは ${MEMO_MAX_LENGTH} 文字以内にしてください。`);
      return;
    }
    setSubmitting(true);
    const result = await call(
      () =>
        api.expenses.$post({
          json: { amount: parsed.value, categoryId: category.id, paymentKind, memo, occurredOn },
        }),
      RecordExpenseResponse,
    );
    if (result.kind !== "ok") {
      setSubmitting(false);
      setError(failureMessage(result));
      return;
    }
    setOccurredOn(today);
    setAmountText("");
    setMemo("");
    setPaymentOverride(null);
    setError(null);
    setRecorded({ amount: result.value.amount, categoryName: category.name });
    await onRecorded();
    setSubmitting(false);
  };

  return {
    occurredOn,
    setOccurredOn,
    amountText,
    categoryId: category?.id ?? null,
    paymentKind,
    memo,
    error,
    submitting,
    recorded,
    setAmountText: (text: string) => {
      setAmountText(text);
      setError(null);
      setRecorded(null);
    },
    selectCategory,
    setPaymentKind: (kind: PaymentKind) => setPaymentOverride(kind),
    setMemo,
    submit,
  };
};
