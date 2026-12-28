import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { Expense } from "../../domain/expense/expense";
import { resolveOccurredOn } from "../../domain/expense/occurred-on";
import { spentAmount } from "../../domain/expense/spent-amount";
import type { CategoryId } from "../../domain/ids";
import { type BoundedYen, Yen } from "../../domain/money/yen";
import type { NonEmptyText } from "../../domain/non-empty-text";
import type { RecordRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";
import type { BaseExpenseDeps } from "./record-expense";

export type RecordDeps = BaseExpenseDeps & { readonly records: RecordRepository };
export type ExpensePatch = {
  readonly occurredOn?: PlainDate;
  readonly amount?: BoundedYen;
  readonly pointsUsed?: BoundedYen;
  readonly categoryId?: CategoryId;
  readonly memo?: NonEmptyText | null;
  readonly fromSavings?: boolean;
};

const missing = (resource: "expense") => ({ type: "RecordNotFound", resource }) as const;
const limit = (scope: "cycle_expenses" | "week_expenses") =>
  ({ type: "AboveTotalLimit", scope }) as const;

export const editExpense = (deps: RecordDeps, id: Expense["id"], patch: ExpensePatch) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    const old = await deps.records.findExpense(cycle, id);
    if (!old) return Result.err(missing("expense"));
    const now = deps.clock.now();
    const date = yield* resolveOccurredOn(
      patch.occurredOn ?? old.occurredOn,
      PlainDate.fromInstant(cycle.startedAt),
      PlainDate.fromInstant(now),
    );
    if (patch.categoryId !== undefined && patch.categoryId !== old.categoryId) {
      const category = (await deps.categories.list()).find((c) => c.id === patch.categoryId);
      if (!category) return Result.err({ type: "CategoryNotFound", id: patch.categoryId } as const);
      if (category.archivedAt !== null) return Result.err({ type: "CategoryArchived" } as const);
    }
    const spent = yield* spentAmount(
      patch.amount ?? old.spent.amount,
      patch.pointsUsed ?? old.spent.pointsUsed,
    );
    const week = PlainDate.weekStart(date);
    const total = await deps.expenses.cycleTotal(cycle.id);
    if (Yen.bounded(total - old.spent.amount + spent.amount).isErr())
      return Result.err(limit("cycle_expenses"));
    const weekly = await deps.expenses.weekTotal(week);
    const replaced = week === PlainDate.weekStart(old.occurredOn) ? old.spent.amount : 0;
    if (Yen.bounded(weekly - replaced + spent.amount).isErr())
      return Result.err(limit("week_expenses"));
    const updated = await deps.records.updateExpense(
      cycle,
      id,
      {
        ...(patch.occurredOn !== undefined ? { occurredOn: date } : {}),
        ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
        ...(patch.memo !== undefined ? { memo: patch.memo } : {}),
        ...(patch.fromSavings !== undefined ? { fromSavings: patch.fromSavings } : {}),
        spent,
      },
      now,
    );
    return updated ? Result.ok(updated) : Result.err(missing("expense"));
  });

export const listExpenses = (deps: Pick<RecordDeps, "setup" | "records">) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.records.listExpenses(cycle));
  });

export const deleteExpense = (deps: Pick<RecordDeps, "setup" | "records">, id: Expense["id"]) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    return (await deps.records.deleteExpense(cycle, id))
      ? Result.ok(undefined)
      : Result.err(missing("expense"));
  });
