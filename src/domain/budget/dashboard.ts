import type { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import type { CategoryId } from "../ids";
import { type BoundedYen, type NonNegativeYen, Yen } from "../money/yen";
import { type Pace, pace } from "./pace";

/** 月枠を設定したカテゴリの、今のサイクルの合計 */
export type CategoryUsage = {
  readonly categoryId: CategoryId;
  readonly budget: BoundedYen;
  readonly spent: BoundedYen;
};

/** 1 日キャップの上限額と、対象カテゴリの今日・今週（月〜日）の合計 */
export type DailyCapUsage = {
  readonly cap: BoundedYen;
  readonly todaySpent: BoundedYen;
  readonly weekSpent: BoundedYen;
};

export type DashboardInput = {
  readonly today: PlainDate;
  readonly cycle: OpenCycle;
  readonly settlementTargetDate: PlainDate;
  readonly debitRecordedTotal: BoundedYen;
  readonly externalRecordedTotal: BoundedYen;
  readonly topUpTotal: BoundedYen;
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
 * 入力は合計の上限以下なので、計算は失敗しない（domain-design §1.2）。
 */
export const buildDashboard = (input: DashboardInput): DashboardView => {
  // 実質あと使える額 ＝ 変動費枠 −（デビット払い入力合計 ＋ 外部払い入力合計）。
  // 外部払いは変動費枠の内数なので、個別枠を超えても二重には引かない（要件 §5.1）
  const spendableRemaining = Yen.linear(
    [input.cycle.variableBudget],
    [input.debitRecordedTotal, input.externalRecordedTotal],
  );
  return {
    spendableRemaining,
    // デビット理論残高 ＝ デビット開始残高 ＋ 途中補充額合計 − デビット払い入力合計
    debitTheoreticalBalance: Yen.linear(
      [input.cycle.debitOpeningBalance, input.topUpTotal],
      [input.debitRecordedTotal],
    ),
    externalTotal: input.externalRecordedTotal,
    categoryRemaining: input.categories.map(categoryRemaining),
    dailyCap: input.dailyCap === null ? null : dailyCapRemaining(input.dailyCap),
    pace: pace(spendableRemaining, input.today, input.settlementTargetDate),
  };
};

/** 個別枠の残り ＝ カテゴリの月枠 − 対象カテゴリの支出合計。負なら超過の警告を出す */
const categoryRemaining = (usage: CategoryUsage): CategoryRemaining => {
  const remaining = Yen.linear([usage.budget], [usage.spent]);
  return { categoryId: usage.categoryId, remaining, over: remaining < 0 };
};

type DailyCapRemaining = { readonly todayRemaining: Yen; readonly weekRemaining: Yen };

/** 今日の残り ＝ 1 日上限 − 今日の合計、今週の残り ＝ 1 日上限 × 7 − 今週の合計（要件 §6） */
const dailyCapRemaining = (usage: DailyCapUsage): DailyCapRemaining => {
  const { cap } = usage;
  return {
    todayRemaining: Yen.linear([cap], [usage.todaySpent]),
    weekRemaining: Yen.linear([cap, cap, cap, cap, cap, cap, cap], [usage.weekSpent]),
  };
};
