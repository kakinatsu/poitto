import { Result } from "better-result";
import type { PlainDate } from "../calendar/plain-date";
import type { Category } from "../category/category";
import type { OpenCycle } from "../cycle/cycle";
import type { CategoryId } from "../ids";
import { type PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import {
  type ExpenseTotals,
  type NewExpense,
  newExpense,
  type RecordExpenseError,
} from "./expense";

export type ShortcutExpenseInput = {
  readonly amount: PositiveBoundedYen;
  readonly category: NonEmptyText | null;
  readonly memo: NonEmptyText | null;
};

export type ShortcutError =
  | { readonly type: "DefaultCategoryNotSet" }
  | { readonly type: "CategoryNotFound" }
  | RecordExpenseError;

type ShortcutSettings = { readonly shortcutDefaultCategoryId: CategoryId | null };

export const resolveShortcutExpense = (
  input: ShortcutExpenseInput,
  settings: ShortcutSettings,
  categories: readonly Category[],
  cycle: OpenCycle,
  today: PlainDate,
  totals: ExpenseTotals,
): Result<{ readonly expense: NewExpense; readonly categoryName: NonEmptyText }, ShortcutError> => {
  const name = input.category;
  const id = settings.shortcutDefaultCategoryId;
  if (name === null && id === null) {
    return Result.err({ type: "DefaultCategoryNotSet" });
  }
  const category = categories.find((c) => (name === null ? c.id === id : c.name === name));
  if (category === undefined) {
    return Result.err({ type: "CategoryNotFound" });
  }
  return newExpense(
    cycle,
    {
      spent: { amount: input.amount, pointsUsed: Yen.zero },
      category,
      occurredOn: today,
      memo: input.memo,
      fromSavings: false,
      source: "shortcut",
    },
    totals,
  ).map((expense) => ({ expense, categoryName: category.name }));
};
