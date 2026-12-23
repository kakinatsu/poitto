// 支出の記録（要件 §5.2、ui-design §6.3）。金額とカテゴリだけで記録できる。発生日は今日が既定、ポイント入力は任意
import { useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import type { DashboardBox } from "../../../contract/dashboard";
import { RecordExpenseResponse } from "../../../contract/expense";
import { MEMO_MAX_LENGTH } from "../../../contract/text";
import { formatDate } from "../../format/date";
import { formatPoints, formatYen, parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";
import type { ActiveCategory } from "../session/use-app-state";

export type RecordedExpense = {
  readonly amount: number;
  readonly pointsUsed: number;
  readonly categoryName: string;
  readonly boxMessage: string;
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

/** 今日の残りに添える文。ほかの枠から引いたときはその額を、そうでなければ貯めた分を出す */
const formatCarryOver = (box: Extract<DashboardBox, { kind: "weekday" }>): string => {
  if (box.overflowToday !== null) {
    return `（「${box.overflowToday.fromBoxName}」から ${formatYen(box.overflowToday.amount)}）`;
  }
  return box.carriedOver > 0 ? `（貯めた分 ${formatYen(box.carriedOver)}）` : "";
};

const formatBoxRemaining = (box: DashboardBox): string => {
  switch (box.kind) {
    case "period":
      return box.weekRemaining < 0
        ? `${box.name}：今週の残り ${formatYen(box.weekRemaining)}（超過）`
        : `${box.name}：今週あと ${formatYen(box.weekRemaining)}`;
    case "weekday": {
      const today =
        box.today.kind === "weekday"
          ? `今日あと ${formatYen(box.today.remaining)}`
          : "今日は対象外";
      return `${box.name}：${today}${formatCarryOver(box)}`;
    }
  }
};

const formatRecordedMessage = (recorded: RecordedExpense): string => {
  const detail =
    recorded.pointsUsed > 0
      ? `${recorded.categoryName}・ポイント ${formatPoints(recorded.pointsUsed)}`
      : recorded.categoryName;
  return `${formatYen(recorded.amount)}（${detail}）を記録しました。${recorded.boxMessage}`;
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

    const parsedAmount = parseYen(amountText);
    if (!parsedAmount.ok || parsedAmount.value > INPUT_AMOUNT_LIMIT) {
      setAmountError("金額は 0 円以上 1 億円以下の整数で入れてください（例：1,000）。");
      return false;
    }
    const parsedPoints =
      pointsText.trim() === "" ? { ok: true as const, value: 0 } : parseYen(pointsText);
    if (!parsedPoints.ok || parsedPoints.value > INPUT_AMOUNT_LIMIT) {
      setPointsError("ポイントは 0 以上 1 億以下の整数で入れてください（例：200）。");
      return false;
    }
    if (parsedAmount.value + parsedPoints.value < 1) {
      setAmountError("金額とポイントの合計は 1 円以上にしてください。");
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
            amount: parsedAmount.value,
            ...(parsedPoints.value > 0 ? { pointsUsed: parsedPoints.value } : {}),
            categoryId: category.id,
            occurredOn,
            memo,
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
    setOccurredOnOverride(null);
    setRecorded({
      amount: result.value.expense.amount,
      pointsUsed: result.value.expense.pointsUsed,
      categoryName: category.name,
      boxMessage: formatBoxRemaining(result.value.box),
    });
    await onRecorded();
    setSubmitting(false);
    return true;
  };

  return {
    amountText,
    pointsText,
    categoryId: category?.id ?? null,
    occurredOn,
    memo,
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
    dismissRecorded: () => setRecorded(null),
    submit,
  };
};
