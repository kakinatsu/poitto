// 初回セットアップの 6 問を、1 問ずつ進める（要件 §5.9、ui-design §5.2・§6.1）
import { useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { ACTIVE_CARDS_MAX } from "../../../contract/card";
import { FirstCycleResponse, SetUpResponse } from "../../../contract/setup";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { parseDayOfMonth } from "../../format/date";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

/** 質問の順（要件 §5.9 の 1〜6） */
export const SETUP_STEPS = [
  "payday",
  "salary",
  "lunch",
  "other",
  "firstCycleOther",
  "balances",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

type SingleValueStep = Exclude<SetupStep, "balances">;
type Answers = Readonly<Record<SingleValueStep, string>>;

export type BalancePlaceKey = "main" | "debit" | "suica" | "paypay" | "cash";
export type PlaceAmounts = Readonly<Record<BalancePlaceKey, string>>;
export type PlaceErrors = Readonly<Record<BalancePlaceKey, string | null>>;

export type SetupCardDraft = {
  readonly key: string;
  readonly name: string;
  readonly unpaidText: string;
  readonly nameError: string | null;
  readonly unpaidError: string | null;
};

export type FirstCycleProration = {
  readonly days: number;
  readonly targetDate: string;
  readonly cycleAmount: number;
  readonly amount: number;
};

const PLACE_KEYS: readonly BalancePlaceKey[] = ["main", "debit", "suica", "paypay", "cash"];
const AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：50,000）。";
const DUPLICATE_CARD_ERROR = "同じ名前のカードがあります。別の名前にしてください。";

const EMPTY_PLACE_ERRORS: PlaceErrors = {
  main: null,
  debit: null,
  suica: null,
  paypay: null,
  cash: null,
};

const readAmount = (text: string): number | null => {
  const parsed = parseYen(text);
  return parsed.ok && parsed.value <= INPUT_AMOUNT_LIMIT ? parsed.value : null;
};

const readStep = (step: SingleValueStep, text: string): number | null =>
  step === "payday" ? parseDayOfMonth(text) : readAmount(text);

const errorFor = (step: SingleValueStep): string =>
  step === "payday" ? "1〜31 の数で入れてください（例：25）。" : AMOUNT_ERROR;

/** GET /api/setup/first-cycle の応答と、そのときの給料日 */
type FirstCyclePeriod = {
  readonly payday: number;
  readonly targetDate: string;
  readonly days: number;
};

/**
 * 5 問目（初回サイクルの昼ごはん以外の額）は、利用者が触るまで 4 問目の額を日割りした額を初期表示する（ui-design §6.1・§7.2）。
 * 日割りの日数は、4 問目から 5 問目へ進むときに GET /api/setup/first-cycle で受け取る（今日はサーバーの時計で決まる）。
 * 受け取れないときは 5 問目へ進まず、失敗の表示（ui-design §5.2）から読み直す
 */
export const useSetupWizard = (
  onDone: () => Promise<void>,
  onAlreadySetUp: () => Promise<void>,
) => {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({
    payday: "",
    salary: "",
    lunch: "",
    other: "",
    firstCycleOther: "",
  });
  const [firstCycleOtherTouched, setFirstCycleOtherTouched] = useState(false);
  const [places, setPlaces] = useState<PlaceAmounts>({
    main: "0",
    debit: "0",
    suica: "0",
    paypay: "0",
    cash: "0",
  });
  const [placeErrors, setPlaceErrors] = useState<PlaceErrors>(EMPTY_PLACE_ERRORS);
  const [cards, setCards] = useState<readonly SetupCardDraft[]>([]);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [unavailableError, setUnavailableError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [period, setPeriod] = useState<FirstCyclePeriod | null>(null);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  /** 読み直し（UnavailableView の再試行）で、どの通信をやり直すか */
  const failedRequest = useRef<"period" | "submit">("submit");
  const cardKeySeq = useRef(0);

  const step = SETUP_STEPS[index] ?? "payday";

  const parsedPayday = parseDayOfMonth(answers.payday);
  const parsedOther = readAmount(answers.other);
  // 5 問目へは、今の給料日で期間を受け取ってからしか進めない。給料日を変えたら、次に 5 問目へ進むときに受け取り直す
  const proration: FirstCycleProration | null =
    period !== null && period.payday === parsedPayday && parsedOther !== null
      ? {
          days: period.days,
          targetDate: period.targetDate,
          cycleAmount: parsedOther,
          amount: Math.min(INPUT_AMOUNT_LIMIT, Math.floor((parsedOther * period.days) / 30)),
        }
      : null;

  const answerOf = (s: SingleValueStep): string => {
    if (s === "firstCycleOther" && !firstCycleOtherTouched) {
      return proration !== null ? String(proration.amount) : answers.other;
    }
    return answers[s];
  };

  const change = (text: string) => {
    if (step === "balances") {
      return;
    }
    if (step === "firstCycleOther") {
      setFirstCycleOtherTouched(true);
    }
    setAnswers((current) => ({ ...current, [step]: text }));
    setFieldError(null);
    setBannerError(null);
  };

  const changePlace = (place: BalancePlaceKey, text: string) => {
    setPlaces((current) => ({ ...current, [place]: text }));
    setPlaceErrors((current) => ({ ...current, [place]: null }));
    setBannerError(null);
  };

  const addCard = () => {
    setCards((current) => {
      if (current.length >= ACTIVE_CARDS_MAX) {
        return current;
      }
      cardKeySeq.current += 1;
      return [
        ...current,
        {
          key: `card-${cardKeySeq.current}`,
          name: "",
          unpaidText: "0",
          nameError: null,
          unpaidError: null,
        },
      ];
    });
    setBannerError(null);
  };

  const removeCard = (key: string) => {
    setCards((current) =>
      current
        .filter((card) => card.key !== key)
        .map((card) =>
          card.nameError === DUPLICATE_CARD_ERROR ? { ...card, nameError: null } : card,
        ),
    );
    setBannerError(null);
  };

  const changeCardName = (key: string, name: string) => {
    setCards((current) =>
      current.map((card) => {
        if (card.key === key) {
          return { ...card, name, nameError: null };
        }
        return card.nameError === DUPLICATE_CARD_ERROR ? { ...card, nameError: null } : card;
      }),
    );
    setBannerError(null);
  };

  const changeCardUnpaid = (key: string, unpaidText: string) => {
    setCards((current) =>
      current.map((card) => (card.key === key ? { ...card, unpaidText, unpaidError: null } : card)),
    );
    setBannerError(null);
  };

  const back = () => {
    setFieldError(null);
    setBannerError(null);
    setIndex((current) => Math.max(0, current - 1));
  };

  const validateBalances = ():
    | {
        readonly ok: true;
        readonly parsedPlaces: Readonly<Record<BalancePlaceKey, number>>;
        readonly parsedCards: readonly { readonly name: string; readonly unpaid: number }[];
      }
    | {
        readonly ok: false;
      } => {
    const nextPlaceErrors: Record<BalancePlaceKey, string | null> = { ...EMPTY_PLACE_ERRORS };
    const parsedPlaceValues: Record<BalancePlaceKey, number> = {
      main: 0,
      debit: 0,
      suica: 0,
      paypay: 0,
      cash: 0,
    };
    let hasError = false;

    for (const key of PLACE_KEYS) {
      const value = readAmount(places[key]);
      if (value === null) {
        nextPlaceErrors[key] = AMOUNT_ERROR;
        hasError = true;
      } else {
        parsedPlaceValues[key] = value;
      }
    }

    const nameCounts = new Map<string, number>();
    for (const card of cards) {
      const trimmed = card.name.trim();
      if (trimmed !== "") {
        nameCounts.set(trimmed, (nameCounts.get(trimmed) ?? 0) + 1);
      }
    }

    const parsedCards: { readonly name: string; readonly unpaid: number }[] = [];
    const nextCards = cards.map((card) => {
      const trimmed = card.name.trim();
      const nameError =
        trimmed === "" || trimmed.length > NAME_MAX_LENGTH
          ? `カード名は 1〜${NAME_MAX_LENGTH} 文字で入れてください。`
          : (nameCounts.get(trimmed) ?? 0) > 1
            ? DUPLICATE_CARD_ERROR
            : null;
      const unpaid = readAmount(card.unpaidText);
      const unpaidError = unpaid === null ? AMOUNT_ERROR : null;
      if (nameError !== null || unpaidError !== null) {
        hasError = true;
      } else if (unpaid !== null) {
        parsedCards.push({ name: trimmed, unpaid });
      }
      return { ...card, nameError, unpaidError };
    });

    if (hasError) {
      setPlaceErrors(nextPlaceErrors);
      setCards(nextCards);
      return { ok: false };
    }
    return { ok: true, parsedPlaces: parsedPlaceValues, parsedCards };
  };

  /** 4 問目から 5 問目へ進む。日割りに使う期間をサーバーから受け取れたら進む */
  const advanceToFirstCycleOther = async (payday: number) => {
    setLoadingPeriod(true);
    setBannerError(null);
    setUnavailableError(null);
    const result = await call(
      () => api.setup["first-cycle"].$get({ query: { payday: String(payday) } }),
      FirstCycleResponse,
    );
    setLoadingPeriod(false);
    if (result.kind === "ok") {
      setPeriod({
        payday,
        targetDate: result.value.settlementTargetDate,
        days: result.value.days,
      });
      setIndex((current) => current + 1);
      return;
    }
    const action = classifyFailure(result);
    if (action.pattern === "unavailable") {
      failedRequest.current = "period";
      setUnavailableError(action.message);
      return;
    }
    setBannerError(failureMessage(result));
  };

  const submit = async () => {
    const payday = parseDayOfMonth(answers.payday);
    const defaultSalary = readAmount(answers.salary);
    const lunchDailyAmount = readAmount(answers.lunch);
    const otherCycleAmount = readAmount(answers.other);
    const firstCycleOtherAmount = readAmount(answerOf("firstCycleOther"));
    if (
      payday === null ||
      defaultSalary === null ||
      lunchDailyAmount === null ||
      otherCycleAmount === null ||
      firstCycleOtherAmount === null
    ) {
      setBannerError("入力に読めない値があります。前の質問に戻って確かめてください。");
      return;
    }

    const validatedBalances = validateBalances();
    if (!validatedBalances.ok) {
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
            defaultSalary,
            lunchDailyAmount,
            otherCycleAmount,
            firstCycleOtherAmount,
            balances: {
              main: validatedBalances.parsedPlaces.main,
              debit: validatedBalances.parsedPlaces.debit,
              suica: validatedBalances.parsedPlaces.suica,
              paypay: validatedBalances.parsedPlaces.paypay,
              cash: validatedBalances.parsedPlaces.cash,
              cards: [...validatedBalances.parsedCards],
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
        setBannerError(action.message);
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
    if (loadingPeriod) {
      return;
    }
    if (step !== "balances") {
      if (readStep(step, answerOf(step)) === null) {
        setFieldError(errorFor(step));
        return;
      }
      setFieldError(null);
      setBannerError(null);
      if (step === "other" && parsedPayday !== null) {
        await advanceToFirstCycleOther(parsedPayday);
        return;
      }
      setIndex((current) => current + 1);
      return;
    }
    failedRequest.current = "submit";
    await submit();
  };

  const retry = async () => {
    setUnavailableError(null);
    if (failedRequest.current === "period" && parsedPayday !== null) {
      await advanceToFirstCycleOther(parsedPayday);
      return;
    }
    await submit();
  };

  return {
    step,
    number: index + 1,
    total: SETUP_STEPS.length,
    value: step === "balances" ? "" : answerOf(step),
    proration,
    places,
    placeErrors,
    cards,
    canAddCard: cards.length < ACTIVE_CARDS_MAX,
    maxCards: ACTIVE_CARDS_MAX,
    fieldError,
    bannerError,
    unavailableError,
    submitting,
    loadingPeriod,
    change,
    changePlace,
    addCard,
    removeCard,
    changeCardName,
    changeCardUnpaid,
    back,
    next,
    retry,
  };
};
