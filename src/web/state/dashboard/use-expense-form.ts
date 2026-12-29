// 支出の記録（要件 §5.2、ui-design §6.3）。金額とカテゴリだけで記録できる。発生日は今日が既定、ポイント入力は任意
import { useState } from "react";
import type { DashboardBox } from "../../../contract/dashboard";
import { RecordExpenseResponse } from "../../../contract/expense";
import { MEMO_MAX_LENGTH } from "../../../contract/text";
import { formatDate } from "../../format/date";
import { formatPoints, formatYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import { paidAmountToShow, readPayment } from "../payment-input";
import type { ActiveCategory } from "../session/use-app-state";

export type RecordedExpense = {
  readonly amount: number;
  readonly pointsUsed: number;
  readonly categoryName: string;
  readonly boxMessage: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** 今日の残りに添える金額。超過があればその額を、なければ貯めた分を出す */
const formatCarryOver = (box: Extract<DashboardBox, { kind: "weekday" }>): string => {
  if (box.overflowToday !== null) {
    return `・超過 ${formatYen(-box.overflowToday.amount)}`;
  }
  return box.carriedOver > 0 ? `・貯めた分 ${formatYen(box.carriedOver)}` : "";
};

const formatBoxRemaining = (box: DashboardBox): string => {
  switch (box.kind) {
    case "period":
      return `今週の残り ${formatYen(box.weekRemaining)}`;
    case "weekday": {
      const today =
        box.today.kind === "weekday"
          ? `今日の残り ${formatYen(box.today.remaining)}`
          : "今日は対象外";
      return `${today}${formatCarryOver(box)}`;
    }
  }
};

/** 1 行目に記録した内容、2 行目に枠の残りを、文章にせずラベルと金額で出す */
const formatRecordedMessage = (recorded: RecordedExpense): string => {
  const detail =
    recorded.pointsUsed > 0
      ? `${recorded.categoryName}・ポイント ${formatPoints(recorded.pointsUsed)}`
      : recorded.categoryName;
  return `記録 ${formatYen(recorded.amount)}（${detail}）\n${recorded.boxMessage}`;
};

export const useExpenseForm = (
  categories: readonly ActiveCategory[],
  today: string,
  cycleStartedOn: string,
  onRecorded: () => Promise<void>,
) => {
  const [amountText, setAmountText] = useState("");
  const [pointsText, setPointsText] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 0);
  /** null の間は API から受け取った today に追従する */
  const [occurredOnOverride, setOccurredOnOverride] = useState<string | null>(null);
  const [memo, setMemo] = useState("");
  const [fromSavings, setFromSavings] = useState(false);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [pointsError, setPointsError] = useState<string | null>(null);
  const [occurredOnError, setOccurredOnError] = useState<string | null>(null);
  const [memoError, setMemoError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [recorded, setRecorded] = useState<RecordedExpense | null>(null);

  // 一覧が変わって選んでいたカテゴリが無くなったときは、先頭に戻す
  const category = categories.find((c) => c.id === categoryId) ?? categories[0];
  const occurredOn = occurredOnOverride ?? today;
  const payment = readPayment(amountText, pointsText);

  const selectCategory = (id: number) => {
    setCategoryId(id);
    setBannerError(null);
  };

  const submit = async (): Promise<boolean> => {
    setAmountError(null);
    setPointsError(null);
    setOccurredOnError(null);
    setMemoError(null);
    setBannerError(null);

    if (!payment.ok) {
      const setError = payment.field === "price" ? setAmountError : setPointsError;
      setError(payment.message);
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
            amount: payment.amount,
            ...(payment.pointsUsed > 0 ? { pointsUsed: payment.pointsUsed } : {}),
            categoryId: category.id,
            occurredOn,
            memo,
            ...(fromSavings ? { fromSavings: true } : {}),
          },
        }),
      RecordExpenseResponse,
    );
    if (result.kind !== "ok") {
      setSubmitting(false);
      const action = classifyFailure(result);
      switch (action.pattern) {
        case "transition":
          if (action.to === "/setup") {
            await onRecorded();
          } else {
            setBannerError(failureMessage(result));
          }
          return false;
        case "inline":
          if (result.kind === "failed" && result.error.type === "OccurredOnOutOfRange") {
            setOccurredOnError(action.message);
          } else {
            setAmountError(action.message);
          }
          return false;
        case "banner":
        case "unavailable":
          setBannerError(action.message);
          return false;
        case "blocking_list":
        case "confirm":
          setBannerError(failureMessage(result));
          return false;
      }
    }

    setAmountText("");
    setPointsText("");
    setMemo("");
    setFromSavings(false);
    setOccurredOnOverride(null);
    setRecorded({
      amount: result.value.expense.amount,
      pointsUsed: result.value.expense.pointsUsed,
      categoryName: category.name,
      boxMessage: result.value.expense.fromSavings
        ? `貯金から（今月） ${formatYen(result.value.fromSavingsTotal)}`
        : formatBoxRemaining(result.value.box),
    });
    await onRecorded();
    setSubmitting(false);
    return true;
  };

  return {
    amountText,
    pointsText,
    paidAmount: paidAmountToShow(payment),
    categoryId: category?.id ?? null,
    occurredOn,
    memo,
    fromSavings,
    amountError,
    pointsError,
    occurredOnError,
    memoError,
    bannerError,
    submitting,
    recorded,
    recordedMessage: recorded === null ? null : formatRecordedMessage(recorded),
    setAmountText: (text: string) => {
      setAmountText(text);
      setAmountError(null);
      setPointsError(null);
      setBannerError(null);
    },
    setPointsText: (text: string) => {
      setPointsText(text);
      setPointsError(null);
      setAmountError(null);
      setBannerError(null);
    },
    selectCategory,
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
    setFromSavings: (checked: boolean) => {
      setFromSavings(checked);
      setBannerError(null);
    },
    dismissRecorded: () => setRecorded(null),
    submit,
  };
};
