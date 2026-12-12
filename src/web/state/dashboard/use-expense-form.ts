// 支出の記録（要件 §5.2、ui-design §6.3）。金額とカテゴリだけで記録できる。支払方法はカテゴリの既定、発生日は今日が既定
import { useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { RecordExpenseResponse } from "../../../contract/expense";
import type { PaymentKind } from "../../../contract/payment-kind";
import { MEMO_MAX_LENGTH } from "../../../contract/text";
import { formatDate } from "../../format/date";
import { formatYen, parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import type { ActiveCategory } from "../session/use-app-state";

export type RecordedExpense = { readonly amount: number; readonly categoryName: string };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

export const useExpenseForm = (
  categories: readonly ActiveCategory[],
  today: string,
  cycleStartedOn: string,
  onRecorded: () => Promise<void>,
) => {
  const [amountText, setAmountText] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 0);
  /** null はカテゴリの既定に従う。利用者が切り替えたときだけ値が入る */
  const [paymentOverride, setPaymentOverride] = useState<PaymentKind | null>(null);
  /** null の間は API から受け取った today に追従する */
  const [occurredOnOverride, setOccurredOnOverride] = useState<string | null>(null);
  const [memo, setMemo] = useState("");
  const [amountError, setAmountError] = useState<string | null>(null);
  const [occurredOnError, setOccurredOnError] = useState<string | null>(null);
  const [memoError, setMemoError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [recorded, setRecorded] = useState<RecordedExpense | null>(null);

  // 一覧が変わって選んでいたカテゴリが無くなったときは、先頭に戻す
  const category = categories.find((c) => c.id === categoryId) ?? categories[0];
  const paymentKind = paymentOverride ?? category?.defaultPaymentKind ?? "debit";
  const occurredOn = occurredOnOverride ?? today;

  const selectCategory = (id: number) => {
    setCategoryId(id);
    setPaymentOverride(null);
    setBannerError(null);
  };

  const submit = async (): Promise<boolean> => {
    setAmountError(null);
    setOccurredOnError(null);
    setMemoError(null);
    setBannerError(null);

    const parsed = parseYen(amountText);
    if (!parsed.ok || parsed.value < 1 || parsed.value > INPUT_AMOUNT_LIMIT) {
      setAmountError("金額は 1 円以上 1 億円以下の整数で入れてください（例：1,200）。");
      return false;
    }
    if (category === undefined) {
      setBannerError("カテゴリを選んでください。");
      return false;
    }
    if (!ISO_DATE.test(occurredOn) || occurredOn < cycleStartedOn || occurredOn > today) {
      setOccurredOnError(
        `日付は ${formatDate(cycleStartedOn)}〜${formatDate(today)} の間で選んでください。`,
      );
      return false;
    }
    if (memo.trim().length > MEMO_MAX_LENGTH) {
      setMemoError(`メモは ${MEMO_MAX_LENGTH} 文字以内にしてください。`);
      return false;
    }

    setSubmitting(true);
    const result = await call(
      () =>
        api.expenses.$post({
          json: {
            amount: parsed.value,
            categoryId: category.id,
            paymentKind,
            occurredOn,
            memo,
          },
        }),
      RecordExpenseResponse,
    );
    if (result.kind !== "ok") {
      setSubmitting(false);
      if (result.kind === "failed" && result.error.type === "OccurredOnOutOfRange") {
        const action = classifyFailure(result);
        setOccurredOnError(
          action.pattern === "inline" ? action.message : (failureMessage(result) ?? ""),
        );
      } else {
        setBannerError(failureMessage(result));
      }
      return false;
    }

    setAmountText("");
    setMemo("");
    setPaymentOverride(null);
    setOccurredOnOverride(null);
    setRecorded({ amount: result.value.amount, categoryName: category.name });
    await onRecorded();
    setSubmitting(false);
    return true;
  };

  return {
    amountText,
    categoryId: category?.id ?? null,
    paymentKind,
    occurredOn,
    memo,
    amountError,
    occurredOnError,
    memoError,
    bannerError,
    submitting,
    recorded,
    recordedMessage:
      recorded === null
        ? null
        : `${formatYen(recorded.amount)}（${recorded.categoryName}）を記録しました`,
    setAmountText: (text: string) => {
      setAmountText(text);
      setAmountError(null);
      setBannerError(null);
    },
    selectCategory,
    setPaymentKind: (kind: PaymentKind) => {
      setPaymentOverride(kind);
      setBannerError(null);
    },
    setOccurredOn: (date: string) => {
      setOccurredOnOverride(date);
      setOccurredOnError(null);
      setBannerError(null);
    },
    setMemo: (text: string) => {
      setMemo(text);
      setMemoError(null);
      setBannerError(null);
    },
    dismissRecorded: () => setRecorded(null),
    submit,
  };
};
