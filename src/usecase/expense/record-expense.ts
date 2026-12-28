import { Result } from "better-result";
import type { BudgetBox } from "../../domain/budget/budget-box";
import { type BoxView, buildDashboard, type CycleTotal } from "../../domain/budget/dashboard";
import { settlementTargetDate } from "../../domain/calendar/payday";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  type Expense,
  type ExpenseSource,
  newExpense,
  type RecordExpenseError,
} from "../../domain/expense/expense";
import { type OccurredOnError, resolveOccurredOn } from "../../domain/expense/occurred-on";
import type { SpentAmount } from "../../domain/expense/spent-amount";
import type { BudgetBoxId, CategoryId } from "../../domain/ids";
import type { NonEmptyText } from "../../domain/non-empty-text";
import type { CalendarOutOfRange } from "../dashboard/get-dashboard";
import type {
  BudgetBoxRepository,
  CategoryRepository,
  Clock,
  DashboardRepository,
  ExpenseRepository,
  SetupRepository,
} from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type BaseExpenseDeps = {
  readonly setup: SetupRepository;
  readonly categories: CategoryRepository;
  readonly expenses: ExpenseRepository;
  readonly clock: Clock;
};

export type RecordExpenseDeps = BaseExpenseDeps & {
  readonly budgetBoxes: BudgetBoxRepository;
  readonly dashboard: DashboardRepository;
};

export type RecordExpenseInput = {
  readonly spent: SpentAmount;
  readonly categoryId: CategoryId;
  /** null は今日（JST） */
  readonly occurredOn: PlainDate | null;
  readonly memo: NonEmptyText | null;
  readonly fromSavings: boolean;
  readonly source: ExpenseSource;
};

export type CategoryNotFound = { readonly type: "CategoryNotFound"; readonly id: CategoryId };

export type RecordedExpenseWithBox = {
  readonly expense: Expense;
  readonly budgetBoxId: BudgetBoxId;
  readonly boxes: readonly BoxView[];
  readonly fromSavingsTotal: CycleTotal;
  readonly budgetBoxes: readonly BudgetBox[];
};

/** 支出を 1 件記録し、その枠の残りと今月の貯金から出した額を添えて返す（POST /api/expenses、要件 §5.2） */
export const recordExpense = (
  deps: RecordExpenseDeps,
  input: RecordExpenseInput,
): Promise<
  Result<
    RecordedExpenseWithBox,
    NotSetUp | CalendarOutOfRange | OccurredOnError | CategoryNotFound | RecordExpenseError
  >
> =>
  Result.gen(async function* () {
    const { cycle, settings } = yield* Result.await(requireSetup(deps.setup));
    const now = deps.clock.now();
    const today = PlainDate.fromInstant(now);
    const cycleStartedOn = PlainDate.fromInstant(cycle.startedAt);
    const target = settlementTargetDate(
      cycleStartedOn,
      settings.payday,
      settings.reminderOffsetDays,
    );
    if (target.isErr()) {
      return Result.err({ type: "CalendarOutOfRange" } satisfies CalendarOutOfRange);
    }
    const occurredOn = yield* resolveOccurredOn(input.occurredOn, cycleStartedOn, today);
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
    const saved = await deps.expenses.insert(expense, now);
    const weekStart = PlainDate.later(PlainDate.weekStart(today), cycleStartedOn);
    const [budgetBoxes, { usage, fromSavingsTotal }] = await Promise.all([
      deps.budgetBoxes.list(),
      deps.dashboard.loadUsage(cycle.id, today, weekStart),
    ]);
    const view = buildDashboard({
      today,
      cycle,
      cycleStart: cycleStartedOn,
      settlementTargetDate: target.value,
      usage,
    });
    return Result.ok({
      expense: saved,
      budgetBoxId: category.budgetBoxId,
      boxes: view.boxes,
      fromSavingsTotal,
      budgetBoxes,
    });
  });
