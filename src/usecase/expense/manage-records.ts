import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { DebitTopUp, Expense } from "../../domain/expense/expense";
import { resolveOccurredOn } from "../../domain/expense/occurred-on";
import { Yen } from "../../domain/money/yen";
import type { RecordRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";
import type { RecordExpenseDeps } from "./record-expense";

export type RecordDeps = RecordExpenseDeps & { readonly records: RecordRepository };
export type ExpensePatch = Partial<
  Pick<Expense, "occurredOn" | "amount" | "memo" | "categoryId" | "paymentKind">
>;
export type TopUpPatch = Partial<Pick<DebitTopUp, "occurredOn" | "amount" | "memo">>;

const missing = (resource: "expense" | "top_up") => ({ type: "RecordNotFound", resource }) as const;
const limit = (scope: "cycle_expenses" | "week_expenses" | "cycle_top_ups") =>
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
    const amount = patch.amount ?? old.amount;
    const week = PlainDate.weekStart(date);
    const total = await deps.expenses.cycleTotal(cycle.id);
    if (Yen.bounded(total - old.amount + amount).isErr())
      return Result.err(limit("cycle_expenses"));
    const weekly = await deps.expenses.weekTotal(week);
    const replaced = week === PlainDate.weekStart(old.occurredOn) ? old.amount : 0;
    if (Yen.bounded(weekly - replaced + amount).isErr()) return Result.err(limit("week_expenses"));
    const updated = await deps.records.updateExpense(cycle, id, patch, now);
    return updated ? Result.ok(updated) : Result.err(missing("expense"));
  });

export const recordTopUp = (deps: RecordDeps, input: TopUpPatch & Pick<DebitTopUp, "amount">) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    const now = deps.clock.now();
    const occurredOn = yield* resolveOccurredOn(
      input.occurredOn ?? null,
      PlainDate.fromInstant(cycle.startedAt),
      PlainDate.fromInstant(now),
    );
    if (Yen.addBounded(await deps.records.topUpTotal(cycle), input.amount).isErr())
      return Result.err(limit("cycle_top_ups"));
    return Result.ok(
      await deps.records.insertTopUp(
        cycle,
        { amount: input.amount, occurredOn, memo: input.memo ?? null },
        now,
      ),
    );
  });

export const editTopUp = (deps: RecordDeps, id: DebitTopUp["id"], patch: TopUpPatch) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    const old = await deps.records.findTopUp(cycle, id);
    if (!old) return Result.err(missing("top_up"));
    const now = deps.clock.now();
    yield* resolveOccurredOn(
      patch.occurredOn ?? old.occurredOn,
      PlainDate.fromInstant(cycle.startedAt),
      PlainDate.fromInstant(now),
    );
    const total = await deps.records.topUpTotal(cycle);
    if (Yen.bounded(total - old.amount + (patch.amount ?? old.amount)).isErr())
      return Result.err(limit("cycle_top_ups"));
    const updated = await deps.records.updateTopUp(cycle, id, patch, now);
    return updated ? Result.ok(updated) : Result.err(missing("top_up"));
  });

export const listExpenses = (deps: RecordDeps) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.records.listExpenses(cycle));
  });
export const deleteExpense = (deps: RecordDeps, id: Expense["id"]) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    return (await deps.records.deleteExpense(cycle, id))
      ? Result.ok(undefined)
      : Result.err(missing("expense"));
  });

export const listTopUps = (deps: RecordDeps) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.records.listTopUps(cycle));
  });
export const deleteTopUp = (deps: RecordDeps, id: DebitTopUp["id"]) =>
  Result.gen(async function* () {
    const { cycle } = yield* Result.await(requireSetup(deps.setup));
    return (await deps.records.deleteTopUp(cycle, id))
      ? Result.ok(undefined)
      : Result.err(missing("top_up"));
  });
