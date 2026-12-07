import type { Instant } from "../calendar/instant";
import { type DayOfMonth, OffsetDays } from "../calendar/payday";
import type { CategoryId } from "../ids";
import type { BoundedYen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { SweepRule } from "../settlement/sweep-rule";

/** 全体設定（要件 §5.4、schema §3.1） */
export type Settings = {
  readonly payday: DayOfMonth;
  readonly reminderOffsetDays: OffsetDays;
  readonly defaultSalary: BoundedYen;
  readonly variableBudget: BoundedYen;
  /** null は 1日キャップなし */
  readonly dailyCapAmount: BoundedYen | null;
  readonly pushEnabled: boolean;
  readonly externalPaymentLabel: NonEmptyText;
  /** null は未設定（schema §8 Q3） */
  readonly shortcutDefaultCategoryId: CategoryId | null;
  readonly sweepRule: SweepRule;
};

/** 初回セットアップの 4 問の答え（要件 §5.9） */
export type SetUpAnswers = {
  readonly payday: DayOfMonth;
  readonly defaultSalary: BoundedYen;
  readonly variableBudget: BoundedYen;
  /** 今のデビット口座の残高。null は省略（variableBudget と同額として扱う。要件 §5.4） */
  readonly debitOpeningBalance: BoundedYen | null;
};

/** 初回サイクル。ID は DB が決める */
export type InitialCycle = {
  readonly startedAt: Instant;
  readonly debitOpeningBalance: BoundedYen;
  readonly variableBudget: BoundedYen;
};

export type InitialSetup = {
  readonly settings: Settings;
  readonly cycle: InitialCycle;
};

/**
 * 初回セットアップで作る設定と初回サイクル（要件 §5.9、schema §3.1・§4.1）。
 * 答えを求めない設定は既定値にする。初回サイクルの変動費枠は、今のデビット口座の残高にする。
 * 月の途中から始めても、実質あと使える額が口座の実際の残高と一致するようにするため
 */
export const initialSetup = (answers: SetUpAnswers, now: Instant): InitialSetup => {
  const opening = answers.debitOpeningBalance ?? answers.variableBudget;
  return {
    settings: {
      payday: answers.payday,
      reminderOffsetDays: OffsetDays.initial,
      defaultSalary: answers.defaultSalary,
      variableBudget: answers.variableBudget,
      dailyCapAmount: null,
      pushEnabled: false,
      externalPaymentLabel: NonEmptyText.initialExternalPaymentLabel,
      shortcutDefaultCategoryId: null,
      sweepRule: { kind: "savings_only" },
    },
    cycle: { startedAt: now, debitOpeningBalance: opening, variableBudget: opening },
  };
};
