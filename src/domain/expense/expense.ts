import { Result } from "better-result";
import type { CalendarTotal, CycleTotal } from "../budget/dashboard";
import type { Instant } from "../calendar/instant";
import type { PlainDate } from "../calendar/plain-date";
import type { Category } from "../category/category";
import type { OpenCycle } from "../cycle/cycle";
import type { CategoryId, CycleId, ExpenseId } from "../ids";
import { Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { SpentAmount } from "./spent-amount";

/** 登録経路（schema §4.3） */
export type ExpenseSource = "web" | "shortcut";

/** 支出（domain-design §3.2、schema §4.3） */
export type Expense = {
  readonly id: ExpenseId;
  readonly createdAt: Instant;
  readonly cycleId: CycleId;
  readonly occurredOn: PlainDate;
  readonly spent: SpentAmount;
  readonly categoryId: CategoryId;
  readonly memo: NonEmptyText | null;
  readonly fromSavings: boolean;
  readonly source: ExpenseSource;
};

/** これから記録する支出。ID は DB が決める */
export type NewExpense = Omit<Expense, "id" | "createdAt">;

/** 記録の入力。発生日は resolveOccurredOn で確かめたもの */
export type ExpenseEntry = {
  readonly spent: SpentAmount;
  readonly category: Category;
  readonly occurredOn: PlainDate;
  readonly memo: NonEmptyText | null;
  readonly fromSavings: boolean;
  readonly source: ExpenseSource;
};

/**
 * 記録する前の合計（要件 §6 合計の上限）。
 * cycle は今のサイクルの日次支出の支出額（ポイントを除く）、
 * week は発生日の暦週（月〜日）の日次支出の支出額（サイクルをまたいで数える）
 */
export type ExpenseTotals = {
  readonly cycle: CycleTotal;
  readonly week: CalendarTotal;
};

export type RecordExpenseError =
  | { readonly type: "CategoryArchived" }
  | { readonly type: "AboveTotalLimit"; readonly scope: "cycle_expenses" | "week_expenses" };

/**
 * 支出を 1 件記録する（要件 §5.2）。アーカイブ済みのカテゴリは指定できない。
 * 足すと合計の上限（1兆円）を超えるなら、その入力を拒む（要件 §6 合計の上限、domain-design §8）
 */
export const newExpense = (
  cycle: OpenCycle,
  entry: ExpenseEntry,
  totals: ExpenseTotals,
): Result<NewExpense, RecordExpenseError> => {
  if (entry.category.archivedAt !== null) {
    return Result.err({ type: "CategoryArchived" });
  }
  if (Yen.addBounded(totals.cycle, entry.spent.amount).isErr()) {
    return Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" });
  }
  if (Yen.addBounded(totals.week, entry.spent.amount).isErr()) {
    return Result.err({ type: "AboveTotalLimit", scope: "week_expenses" });
  }
  return Result.ok({
    cycleId: cycle.id,
    occurredOn: entry.occurredOn,
    spent: entry.spent,
    categoryId: entry.category.id,
    memo: entry.memo,
    fromSavings: entry.fromSavings,
    source: entry.source,
  });
};
