// 初回セットアップの 4 問を、1 問ずつ進める（要件 §5.9）
import { useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { SetUpResponse } from "../../../contract/setup";
import { parseDayOfMonth } from "../../format/date";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { failureMessage } from "../error-message";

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
export const useSetupWizard = (onDone: () => Promise<void>) => {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({
    payday: "",
    salary: "",
    budget: "",
    balance: "",
  });
  const [balanceTouched, setBalanceTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const step = SETUP_STEPS[index] ?? "payday";
  const answerOf = (s: SetupStep) =>
    s === "balance" && !balanceTouched ? answers.budget : answers[s];

  const change = (text: string) => {
    if (step === "balance") {
      setBalanceTouched(true);
    }
    setAnswers({ ...answers, [step]: text });
    setError(null);
  };

  const back = () => {
    setError(null);
    setIndex(Math.max(0, index - 1));
  };

  const submit = async () => {
    const payday = parseDayOfMonth(answers.payday);
    const salary = readAmount(answers.salary);
    const budget = readAmount(answers.budget);
    const balance = readAmount(answerOf("balance"));
    if (payday === null || salary === null || budget === null || balance === null) {
      setError("入力に読めない値があります。前の質問に戻って確かめてください。");
      return;
    }
    setSubmitting(true);
    const result = await call(
      () =>
        api.setup.$post({
          json: {
            payday,
            defaultSalary: salary,
            variableBudget: budget,
            debitOpeningBalance: balance,
          },
        }),
      SetUpResponse,
    );
    if (result.kind === "ok") {
      // 一覧の読み直しが終わって画面が切り替わるまで、送信中のまま入力を止めておく
      await onDone();
      return;
    }
    setSubmitting(false);
    setError(failureMessage(result));
  };

  const next = async () => {
    if (readStep(step, answerOf(step)) === null) {
      setError(errorFor(step));
      return;
    }
    if (index < SETUP_STEPS.length - 1) {
      setError(null);
      setIndex(index + 1);
      return;
    }
    await submit();
  };

  return {
    step,
    number: index + 1,
    total: SETUP_STEPS.length,
    value: answerOf(step),
    /** 4 問目で表示する、3 問目の金額（初期値の説明に使う） */
    budgetText: answers.budget,
    error,
    submitting,
    change,
    back,
    next,
  };
};
