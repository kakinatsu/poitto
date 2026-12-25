// 初回セットアップの 6 問を、1 問ずつ進める（要件 §5.9、ui-design §5.2・§6.1）
import { useRef, useState } from "react";
import { INPUT_AMOUNT_LIMIT } from "../../../contract/amount";
import { ACTIVE_CARDS_MAX } from "../../../contract/card";
import { GetFirstCycleResponse, SetUpResponse } from "../../../contract/setup";
import { NAME_MAX_LENGTH } from "../../../contract/text";
import { parseDayOfMonth } from "../../format/date";
import { parseYen } from "../../format/yen";
import { api } from "../api-client";
import { call } from "../call";
import { classifyFailure, failureMessage } from "../error-message";

/**
 * 質問の順（要件 §5.9）。残高を先に聞き、最後に初回サイクルで使うつもりの額を聞く。
 * 使うつもりの額を、今使えるお金（残高の合計 − カードの未払い）と並べて決められるようにするため
 */
export const SETUP_STEPS = [
  "payday",
  "salary",
  "lunch",
  "other",
  "balances",
  "firstCycleOther",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

type SingleValueStep = Exclude<SetupStep, "balances">;
type Answers = Readonly<Record<SingleValueStep, string>>;

export type BalancePlaceKey = "main" | "debit" | "suica" | "paypay" | "cash";
export type PlaceAmounts = Readonly<Record<BalancePlaceKey, string>>;
export type PlaceErrors = Readonly<Record<BalancePlaceKey, string | null>>;

/** カードの未払いは、カード会社のアプリに出る 2 つの額を別々に入れ、足し算はアプリがする */
export type CardAmountField = "billed" | "pending";

export type SetupCardDraft = {
  readonly key: string;
  readonly name: string;
  /** 次回請求額 */
  readonly billedText: string;
  /** 未確定の利用額 */
  readonly pendingText: string;
  readonly nameError: string | null;
  readonly billedError: string | null;
  readonly pendingError: string | null;
};

export type FirstCycleProration = {
  readonly days: number;
  readonly targetDate: string;
  readonly cycleAmount: number;
  readonly amount: number;
};

/**
 * 最後の問いで、使うつもりの額と並べて見せる値。どれも表示のための目安で、保存はしない。
 * 昼ごはんの初回の額は、2 回目以降のサイクルと同じく、登録したときにサーバーが平日の数から決める
 */
export type FirstCycleDeclaration = {
  /** 3 問目の昼ごはんの 1 日の額 */
  readonly lunchDailyAmount: number;
  /** 昼ごはんの目安（1 日の額 × 次の精算目安日の前日までの平日の数）。平日の数を受け取れなかったときは null */
  readonly lunchEstimate: number | null;
  /** 昼ごはんの目安（分かれば）と、入力中のそれ以外の合計の目安。それ以外が読めないときは null */
  readonly total: number | null;
  /** 5 つの場所の残高の合計 */
  readonly assetsTotal: number;
  /** カードの未払いの合計 */
  readonly cardsUnpaid: number;
  /** 使えるお金（正味残高）＝ 残高の合計 − カードの未払い */
  readonly netBalance: number;
  /** 合計の目安が、使えるお金を超える。知らせるだけで、止めない */
  readonly exceedsNetBalance: boolean;
};

type ParsedBalances = {
  readonly parsedPlaces: Readonly<Record<BalancePlaceKey, number>>;
  readonly parsedCards: readonly { readonly name: string; readonly unpaid: number }[];
};

const PLACE_KEYS: readonly BalancePlaceKey[] = ["main", "debit", "suica", "paypay", "cash"];
const AMOUNT_ERROR = "0 円以上 1 億円以下の整数で入れてください（例：50,000）。";
const DUPLICATE_CARD_ERROR = "同じ名前のカードがあります。別の名前にしてください。";
const CARD_TOTAL_ERROR = "次回請求額と未確定の利用額の合計が 1 億円を超えています。";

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

/**
 * 最後の問いは、初回サイクル（今日から次回精算目安日の前日まで）で使うつもりの額の宣言である（要件 §5.9）。
 * それ以外の欄は、利用者が触るまで、4 問目の額を日割りした参考の額を初期表示する（ui-design §6.1・§7.2）。
 * 日数・目安日・平日の数は、残高の問いから進むときに GET /api/setup/first-cycle で受け取る。
 * 受け取れなくても宣言は成り立つので、参考の額を出さずに、空の入力欄で進める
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
  const [firstCycle, setFirstCycle] = useState<GetFirstCycleResponse | null>(null);
  const [balances, setBalances] = useState<ParsedBalances | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const cardKeySeq = useRef(0);

  const step = SETUP_STEPS[index] ?? "payday";

  const parsedOther = readAmount(answers.other);
  // 参考の額は、firstCycle を受け取れたときだけ出す
  const proration: FirstCycleProration | null =
    firstCycle !== null && parsedOther !== null
      ? {
          days: firstCycle.days,
          targetDate: firstCycle.settlementTargetDate,
          cycleAmount: parsedOther,
          amount: Math.min(INPUT_AMOUNT_LIMIT, Math.floor((parsedOther * firstCycle.days) / 30)),
        }
      : null;

  const answerOf = (s: SingleValueStep): string => {
    if (s === "firstCycleOther" && !firstCycleOtherTouched && proration !== null) {
      return String(proration.amount);
    }
    return answers[s];
  };

  const parsedLunch = readAmount(answers.lunch);
  const declaration: FirstCycleDeclaration | null =
    balances === null || parsedLunch === null
      ? null
      : (() => {
          const assetsTotal = PLACE_KEYS.reduce((sum, key) => sum + balances.parsedPlaces[key], 0);
          const cardsUnpaid = balances.parsedCards.reduce((sum, card) => sum + card.unpaid, 0);
          const netBalance = assetsTotal - cardsUnpaid;
          const lunchEstimate = firstCycle === null ? null : parsedLunch * firstCycle.weekdays;
          const other = readAmount(answerOf("firstCycleOther"));
          const total = other === null ? null : other + (lunchEstimate ?? 0);
          return {
            lunchDailyAmount: parsedLunch,
            lunchEstimate,
            total,
            assetsTotal,
            cardsUnpaid,
            netBalance,
            exceedsNetBalance: total !== null && total > netBalance,
          };
        })();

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
          billedText: "0",
          pendingText: "0",
          nameError: null,
          billedError: null,
          pendingError: null,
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

  const changeCardAmount = (key: string, field: CardAmountField, text: string) => {
    setCards((current) =>
      current.map((card) => {
        if (card.key !== key) {
          return card;
        }
        // 合計が上限を超えたときの知らせは未確定の利用額の欄に出すので、どちらを直しても消す
        return field === "billed"
          ? { ...card, billedText: text, billedError: null, pendingError: null }
          : { ...card, pendingText: text, pendingError: null };
      }),
    );
    setBannerError(null);
  };

  const back = () => {
    setFieldError(null);
    setBannerError(null);
    setIndex((current) => Math.max(0, current - 1));
  };

  const validateBalances = ():
    | ({ readonly ok: true } & ParsedBalances)
    | { readonly ok: false } => {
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
      const billed = readAmount(card.billedText);
      const pending = readAmount(card.pendingText);
      const billedError = billed === null ? AMOUNT_ERROR : null;
      const pendingError =
        pending === null
          ? AMOUNT_ERROR
          : billed !== null && billed + pending > INPUT_AMOUNT_LIMIT
            ? CARD_TOTAL_ERROR
            : null;
      if (
        nameError !== null ||
        billedError !== null ||
        pendingError !== null ||
        billed === null ||
        pending === null
      ) {
        hasError = true;
      } else {
        parsedCards.push({ name: trimmed, unpaid: billed + pending });
      }
      return { ...card, nameError, billedError, pendingError };
    });

    if (hasError) {
      setPlaceErrors(nextPlaceErrors);
      setCards(nextCards);
      return { ok: false };
    }
    return { ok: true, parsedPlaces: parsedPlaceValues, parsedCards };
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

    const validatedBalances = balances;
    if (validatedBalances === null) {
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

  /**
   * 残高の問いから最後の問いへ進む。残高を確かめてから、参考の額に使う初回サイクルの日数・目安日・平日の数を受け取る。
   * 受け取れなかったときも進む。参考の額を出さず、それ以外の欄は空のままにする
   */
  const leaveBalances = async () => {
    const validated = validateBalances();
    if (!validated.ok) {
      return;
    }
    setBalances({ parsedPlaces: validated.parsedPlaces, parsedCards: validated.parsedCards });
    setFieldError(null);
    setBannerError(null);
    const payday = parseDayOfMonth(answers.payday);
    if (payday === null) {
      setFirstCycle(null);
    } else {
      setSubmitting(true);
      const result = await call(
        () => api.setup["first-cycle"].$get({ query: { payday: String(payday) } }),
        GetFirstCycleResponse,
      );
      setSubmitting(false);
      setFirstCycle(result.kind === "ok" ? result.value : null);
    }
    setIndex((current) => current + 1);
  };

  const next = async () => {
    if (step === "balances") {
      await leaveBalances();
      return;
    }
    if (readStep(step, answerOf(step)) === null) {
      setFieldError(errorFor(step));
      return;
    }
    setFieldError(null);
    setBannerError(null);
    if (step === "firstCycleOther") {
      await submit();
      return;
    }
    setIndex((current) => current + 1);
  };

  const retry = async () => {
    setUnavailableError(null);
    await submit();
  };

  return {
    step,
    number: index + 1,
    total: SETUP_STEPS.length,
    value: step === "balances" ? "" : answerOf(step),
    proration,
    declaration,
    places,
    placeErrors,
    cards,
    canAddCard: cards.length < ACTIVE_CARDS_MAX,
    maxCards: ACTIVE_CARDS_MAX,
    fieldError,
    bannerError,
    unavailableError,
    submitting,
    change,
    changePlace,
    addCard,
    removeCard,
    changeCardName,
    changeCardAmount,
    back,
    next,
    retry,
  };
};
