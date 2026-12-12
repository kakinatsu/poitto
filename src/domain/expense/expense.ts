import { Result } from "better-result";
import type { CalendarTotal, CycleTotal } from "../budget/dashboard";
import type { Instant } from "../calendar/instant";
import type { PlainDate } from "../calendar/plain-date";
import type { Category } from "../category/category";
import type { OpenCycle } from "../cycle/cycle";
import type { CategoryId, CycleId, ExpenseId } from "../ids";
import { type PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { PaymentKind } from "./payment-kind";

/** 登録経路（schema §4.2） */
export type ExpenseSource = "web" | "shortcut";

/** 支出（domain-design §3.2、schema §4.2） */
export type Expense = {
  readonly id: ExpenseId;
  readonly createdAt: Instant;
  readonly cycleId: CycleId;
  readonly occurredOn: PlainDate;
  readonly amount: PositiveBoundedYen;
  readonly categoryId: CategoryId;
  readonly paymentKind: PaymentKind;
  readonly memo: NonEmptyText | null;
  readonly source: ExpenseSource;
};

/** これから記録する支出。ID は DB が決める */
export type NewExpense = Omit<Expense, "id" | "createdAt">;

/** 記録の入力。発生日は resolveOccurredOn で確かめたもの */
export type ExpenseEntry = {
  readonly amount: PositiveBoundedYen;
  readonly category: Category;
  /** null はカテゴリの既定の支払方法（要件 §5.2） */
  readonly paymentKind: PaymentKind | null;
  readonly occurredOn: PlainDate;
  readonly memo: NonEmptyText | null;
  readonly source: ExpenseSource;
};

/**
 * 記録する前の合計（要件 §6 合計の上限）。
 * cycle は今のサイクルの日次支出（デビット払いと外部払いを合わせる）、
 * week は発生日の暦週（月〜日）の日次支出（サイクルをまたいで数える）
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
  if (Yen.addBounded(totals.cycle, entry.amount).isErr()) {
    return Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" });
  }
  if (Yen.addBounded(totals.week, entry.amount).isErr()) {
    return Result.err({ type: "AboveTotalLimit", scope: "week_expenses" });
  }
  return Result.ok({
    cycleId: cycle.id,
    occurredOn: entry.occurredOn,
    amount: entry.amount,
    categoryId: entry.category.id,
    paymentKind: entry.paymentKind ?? entry.category.defaultPaymentKind,
    memo: entry.memo,
    source: entry.source,
  });
};

export type DebitTopUp = Pick<
  Expense,
  "createdAt" | "cycleId" | "occurredOn" | "amount" | "memo"
> & {
  readonly id: import("../ids").DebitTopUpId;
};
