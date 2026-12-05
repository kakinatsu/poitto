import { Result } from "better-result";
import type { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import type { CategoryId } from "../ids";
import { type NonNegativeYen, Yen, type YenError } from "../money/yen";
import { type Pace, pace } from "./pace";

/** 月枠を設定したカテゴリの、今のサイクルの合計 */
export type CategoryUsage = {
  readonly categoryId: CategoryId;
  readonly budget: NonNegativeYen;
  readonly spent: NonNegativeYen;
};

/** 1 日キャップの上限額と、対象カテゴリの今日・今週（月〜日）の合計 */
export type DailyCapUsage = {
  readonly cap: NonNegativeYen;
  readonly todaySpent: NonNegativeYen;
  readonly weekSpent: NonNegativeYen;
};

export type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: OpenCycle;
  readonly settlementTargetDate: PlainDate;
  readonly debitRecordedTotal: NonNegativeYen;
  readonly externalRecordedTotal: NonNegativeYen;
  readonly topUpTotal: NonNegativeYen;
  readonly categories: readonly CategoryUsage[];
  readonly dailyCap: DailyCapUsage | null;
};

export type CategoryRemaining = {
  readonly categoryId: CategoryId;
  readonly remaining: Yen;
  readonly over: boolean;
};

export type DashboardView = {
  readonly spendableRemaining: Yen;
  readonly debitTheoreticalBalance: Yen;
  readonly externalTotal: NonNegativeYen;
  readonly categoryRemaining: readonly CategoryRemaining[];
  readonly dailyCap: DailyCapRemaining | null;
  readonly pace: Pace;
};

/**
 * ダッシュボードの値（要件 §5.1・§6 平時ダッシュボード、domain-design §3.6）。
 * 失敗するのは、途中の値が安全な整数の範囲を超えるときだけ（domain-design §1.2）。
 */
export const buildDashboard = (input: DashboardInput): Result<DashboardView, YenError> =>
  Result.gen(function* () {
    // 実質あと使える額 ＝ 変動費枠 −（デビット払い入力合計 ＋ 外部払い入力合計）。
    // 外部払いは変動費枠の内数なので、個別枠を超えても二重には引かない（要件 §5.1）
    const recorded = yield* Yen.add(input.debitRecordedTotal, input.externalRecordedTotal);
    const spendableRemaining = yield* Yen.sub(input.cycle.variableBudget, recorded);
    // デビット理論残高 ＝ デビット開始残高 ＋ 途中補充額合計 − デビット払い入力合計
    const debitStart = yield* Yen.add(input.cycle.debitOpeningBalance, input.topUpTotal);
    const debitTheoreticalBalance = yield* Yen.sub(debitStart, input.debitRecordedTotal);
    const categories = yield* Result.all(input.categories.map(categoryRemaining));
    const dailyCap = input.dailyCap === null ? null : yield* dailyCapRemaining(input.dailyCap);

    return Result.ok({
      spendableRemaining,
      debitTheoreticalBalance,
      externalTotal: input.externalRecordedTotal,
      categoryRemaining: categories,
      dailyCap,
      pace: pace(spendableRemaining, input.today, input.settlementTargetDate),
    });
  });

/** 個別枠の残り ＝ カテゴリの月枠 − 対象カテゴリの支出合計。負なら超過の警告を出す */
const categoryRemaining = (usage: CategoryUsage): Result<CategoryRemaining, YenError> =>
  Yen.sub(usage.budget, usage.spent).map((remaining) => ({
    categoryId: usage.categoryId,
    remaining,
    over: remaining < 0,
  }));

const DAYS_PER_WEEK = 7;

type DailyCapRemaining = { readonly todayRemaining: Yen; readonly weekRemaining: Yen };

/** 今日の残り ＝ 1 日上限 − 今日の合計、今週の残り ＝ 1 日上限 × 7 − 今週の合計（要件 §6） */
const dailyCapRemaining = (usage: DailyCapUsage): Result<DailyCapRemaining, YenError> =>
  Result.gen(function* () {
    const todayRemaining = yield* Yen.sub(usage.cap, usage.todaySpent);
    const weekCap = yield* Yen.sumNonNegative(
      Array.from({ length: DAYS_PER_WEEK }, () => usage.cap),
    );
    const weekRemaining = yield* Yen.sub(weekCap, usage.weekSpent);
    return Result.ok({ todayRemaining, weekRemaining });
  });
