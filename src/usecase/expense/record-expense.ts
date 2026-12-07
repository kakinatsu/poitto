import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  type Expense,
  type ExpenseSource,
  newExpense,
  type RecordExpenseError,
} from "../../domain/expense/expense";
import { type OccurredOnError, resolveOccurredOn } from "../../domain/expense/occurred-on";
import type { PaymentKind } from "../../domain/expense/payment-kind";
import type { CategoryId } from "../../domain/ids";
import type { PositiveBoundedYen } from "../../domain/money/yen";
import type { NonEmptyText } from "../../domain/non-empty-text";
import type { CategoryRepository, Clock, ExpenseRepository, SetupRepository } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type RecordExpenseDeps = {
  readonly setup: SetupRepository;
  readonly categories: CategoryRepository;
  readonly expenses: ExpenseRepository;
  readonly clock: Clock;
};

export type RecordExpenseInput = {
  readonly amount: PositiveBoundedYen;
  readonly categoryId: CategoryId;
  /** null はカテゴリの既定 */
  readonly paymentKind: PaymentKind | null;
  /** null は今日（JST） */
  readonly occurredOn: PlainDate | null;
  readonly memo: NonEmptyText | null;
  readonly source: ExpenseSource;
};

export type CategoryNotFound = { readonly type: "CategoryNotFound"; readonly id: CategoryId };

/** 支出を 1 件記録する（POST /api/expenses、要件 §5.2） */
export const recordExpense = (
  deps: RecordExpenseDeps,
  input: RecordExpenseInput,
): Promise<Result<Expense, NotSetUp | OccurredOnError | CategoryNotFound | RecordExpenseError>> =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    const now = deps.clock.now();
    const occurredOn = yield* resolveOccurredOn(
      input.occurredOn,
      PlainDate.fromInstant(cycle.startedAt),
      PlainDate.fromInstant(now),
    );
    const category = (await deps.categories.list()).find((c) => c.id === input.categoryId);
    if (category === undefined) {
      return Result.err({
        type: "CategoryNotFound",
        id: input.categoryId,
      } satisfies CategoryNotFound);
    }
    const totals = {
      cycle: await deps.expenses.cycleTotal(cycle.id),
      week: await deps.expenses.weekTotal(PlainDate.weekStart(occurredOn)),
    };
    const expense = yield* newExpense(cycle, { ...input, category, occurredOn }, totals);
    return Result.ok(await deps.expenses.insert(expense, now));
  });
