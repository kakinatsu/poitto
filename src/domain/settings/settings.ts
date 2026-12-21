import { Result } from "better-result";
import { DateRange } from "../calendar/date-range";
import type { Instant } from "../calendar/instant";
import { type DayOfMonth, OffsetDays, settlementTargetDate } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { weekdaysBetween } from "../calendar/weekday";
import type { CategoryId } from "../ids";
import { type BoundedYen, type SignedBoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { SweepRule } from "../settlement/sweep-rule";

/** 全体設定（要件 §5.4、schema §3.1） */
export type Settings = {
  readonly payday: DayOfMonth;
  readonly reminderOffsetDays: OffsetDays;
  readonly defaultSalary: BoundedYen;
  readonly pushEnabled: boolean;
  /** null は未設定（schema §8 Q3） */
  readonly shortcutDefaultCategoryId: CategoryId | null;
  readonly sweepRule: SweepRule;
};

export type SetUpCard = { readonly name: NonEmptyText; readonly unpaid: BoundedYen };

export type SetUpBalances = {
  readonly main: BoundedYen;
  readonly debit: BoundedYen;
  readonly suica: BoundedYen;
  readonly paypay: BoundedYen;
  readonly cash: BoundedYen;
  readonly cards: readonly SetUpCard[];
};

/** 初回セットアップの 6 問の答え（要件 §5.9、domain-design §7.1） */
export type SetUpAnswers = {
  readonly payday: DayOfMonth;
  readonly defaultSalary: BoundedYen;
  readonly lunchDailyAmount: BoundedYen;
  readonly otherCycleAmount: BoundedYen;
  readonly firstCycleOtherAmount: BoundedYen;
  /**
   * 初回サイクルの昼ごはんの額を決める平日の数。利用者が画面で「1 日の額 × 平日の数」を見て合意した数（0 以上の整数）。
   * null は、画面が平日の数を受け取れず額を見せなかったときで、登録の時点の平日の数で決める
   */
  readonly firstCycleLunchWeekdays: number | null;
  readonly balances: SetUpBalances;
};

export type InitialSetupError =
  | { readonly type: "CalendarOutOfRange" }
  | { readonly type: "AboveTotalLimit" };

export type InitialSetup = {
  readonly settings: Settings;
  readonly budgetBoxes: {
    readonly lunch: { readonly name: NonEmptyText; readonly dailyAmount: BoundedYen };
    readonly other: { readonly name: NonEmptyText; readonly cycleAmount: BoundedYen };
  };
  readonly cards: readonly NonEmptyText[];
  readonly cycle: {
    readonly startedAt: Instant;
    readonly openingNetBalance: SignedBoundedYen;
    readonly lunchCycleAmount: BoundedYen;
    readonly otherCycleAmount: BoundedYen;
  };
};

const aboveLimit = (): InitialSetupError => ({ type: "AboveTotalLimit" });

/**
 * 初回セットアップで作る設定・予算の枠・カード・初回サイクル（要件 §5.9、schema §3.1・§3.2・§3.5・§4.1・§4.2）。
 * 答えを求めない設定は既定値にする。初回サイクルの「それ以外」の額は、最後の問いで利用者が宣言した額にする。
 * 昼ごはんの額は「1 日の額 × 平日の数」で、平日の数は利用者が画面で見て合意した数があればそれ、なければ登録の時点の数にする。
 */
export const initialSetup = (
  answers: SetUpAnswers,
  now: Instant,
): Result<InitialSetup, InitialSetupError> =>
  Result.gen(function* () {
    const start = PlainDate.fromInstant(now);
    const target = yield* settlementTargetDate(start, answers.payday, OffsetDays.initial).mapError(
      (): InitialSetupError => ({ type: "CalendarOutOfRange" }),
    );
    // 画面で見せて合意した平日の数があれば、それで数える。登録の時点の数では数え直さない
    const weekdays =
      answers.firstCycleLunchWeekdays ?? weekdaysBetween(DateRange.fromUntil(start, target));
    const lunchCycleAmount = yield* Yen.timesBounded(answers.lunchDailyAmount, weekdays).mapError(
      aboveLimit,
    );
    const { main, debit, suica, paypay, cash, cards } = answers.balances;
    const assets = yield* Yen.sumBounded([main, debit, suica, paypay, cash]).mapError(aboveLimit);
    const cardsUnpaid = yield* Yen.sumBounded(cards.map((card) => card.unpaid)).mapError(
      aboveLimit,
    );
    const openingNetBalance = yield* Yen.signedBounded(
      Yen.linear([assets], [cardsUnpaid]),
    ).mapError(aboveLimit);
    const setup: InitialSetup = {
      settings: {
        payday: answers.payday,
        reminderOffsetDays: OffsetDays.initial,
        defaultSalary: answers.defaultSalary,
        pushEnabled: false,
        shortcutDefaultCategoryId: null,
        sweepRule: { kind: "savings_only" },
      },
      budgetBoxes: {
        lunch: { name: NonEmptyText.initialLunchBoxName, dailyAmount: answers.lunchDailyAmount },
        other: { name: NonEmptyText.initialOtherBoxName, cycleAmount: answers.otherCycleAmount },
      },
      cards: cards.map((card) => card.name),
      cycle: {
        startedAt: now,
        openingNetBalance,
        lunchCycleAmount,
        otherCycleAmount: answers.firstCycleOtherAmount,
      },
    };
    return Result.ok(setup);
  });
