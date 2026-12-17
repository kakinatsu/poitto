// 初回セットアップの 4 問を、1 問ずつ進める（要件 §5.9、ui-design §5.2・§6.1）
import { useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { SetUpResponse } from "../../../contract/setup";
import { parseDayOfMonth } from "../../format/date";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

/** 質問の順（要件 §5.9 の 1〜4） */
export const SETUP_STEPS = ["payday", "salary", "budget", "balance"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

type Answers = Readonly<Record<SetupStep, string>>;

const AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：50,000）。";

const readAmount = (text: string): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value <= INPUT_AMOUNT_LIMIT ? parsed.value : null;
};

const readStep = (step: SetupStep, text: string): number | null =>
  step === "payday" ? parseDayOfMonth(text) : readAmount(text);

const errorFor = (step: SetupStep): string =>
  step === "payday" ? "1〜31 の数で入れてください（例：25）。" : AMOUNT_ERROR;

/**
 * 4 問目（今のデビット口座の残高）は、利用者が触るまで 3 問目（変動費の月枠）と同じ値を出す（要件 §5.9 の初期値）。
 * 分からなければ、そのまま進めば月枠と同じ額で始まる
 */
export const useSetupWizard = (
  onDone: () => Promise<void>,
  onAlreadySetUp: () => Promise<void>,
) => {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({
    payday: "",
    salary: "",
    budget: "",
    balance: "",
  });
  const [balanceTouched, setBalanceTouched] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [unavailableError, setUnavailableError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const step = SETUP_STEPS[index] ?? "payday";
  const answerOf = (s: SetupStep) =>
    s === "balance" && !balanceTouched ? answers.budget : answers[s];

  const change = (text: string) => {
    if (step === "balance") {
      setBalanceTouched(true);
    }
    setAnswers({ ...answers, [step]: text });
    setFieldError(null);
    setBannerError(null);
  };

  const back = () => {
    setFieldError(null);
    setBannerError(null);
    setIndex(Math.max(0, index - 1));
  };

  const submit = async () => {
    const payday = parseDayOfMonth(answers.payday);
    const salary = readAmount(answers.salary);
    const budget = readAmount(answers.budget);
    const balance = readAmount(answerOf("balance"));
    if (payday === null || salary === null || budget === null || balance === null) {
      setBannerError("入力に読めない値があります。前の質問に戻って確かめてください。");
      return;
    }
    setSubmitting(true);
    setFieldError(null);
    setBannerError(null);
    setUnavailableError(null);
    const result = await call(
      () =>
        api.setup.$post({
          json: {
            payday,
            defaultSalary: salary,
            lunchDailyAmount: 0,
            otherCycleAmount: budget,
            firstCycleOtherAmount: budget,
            balances: {
              main: 0,
              debit: balance,
              suica: 0,
              paypay: 0,
              cash: 0,
              cards: [],
            },
          },
        }),
      SetUpResponse,
    );
    if (result.kind === "ok") {
      // 一覧の読み直しが終わって画面が切り替わるまで、送信中のまま入力を止めておく
      await onDone();
      return;
    }
    const action = classifyFailure(result);
    switch (action.pattern) {
      case "transition":
        if (action.to === "/") {
          await onAlreadySetUp();
          return;
        }
        setSubmitting(false);
        setBannerError(failureMessage(result));
        return;
      case "inline":
        setSubmitting(false);
        setFieldError(action.message);
        return;
      case "banner":
        setSubmitting(false);
        setBannerError(action.message);
        return;
      case "unavailable":
        setSubmitting(false);
        setUnavailableError(action.message);
        return;
      case "blocking_list":
      case "confirm":
        setSubmitting(false);
        setBannerError(failureMessage(result));
        return;
    }
  };

  const next = async () => {
    if (readStep(step, answerOf(step)) === null) {
      setFieldError(errorFor(step));
      return;
    }
    if (index < SETUP_STEPS.length - 1) {
      setFieldError(null);
      setBannerError(null);
      setIndex(index + 1);
      return;
    }
    await submit();
  };

  const retry = async () => {
    setUnavailableError(null);
    await submit();
  };

  return {
    step,
    number: index + 1,
    total: SETUP_STEPS.length,
    value: answerOf(step),
    /** 4 問目で表示する、3 問目の金額（初期値の説明に使う） */
    budgetText: answers.budget,
    fieldError,
    bannerError,
    unavailableError,
    submitting,
    change,
    back,
    next,
    retry,
  };
};
