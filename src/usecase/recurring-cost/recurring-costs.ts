import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  planRecurringCostUpdate,
  type RecurringCostEntry,
  type RecurringCostInput,
} from "../../domain/recurring-cost/recurring-cost";
import { renderRecurringCosts } from "../../domain/recurring-cost/render-recurring-costs";
import type { Clock, RecurringCostRepository, SetupRepository } from "../ports";
import { requireSetup } from "../setup/require-setup";

export type RecurringCostDeps = {
  readonly setup: SetupRepository;
  readonly recurringCosts: RecurringCostRepository;
  readonly clock: Clock;
};

export type RecurringCostList = {
  readonly today: PlainDate;
  readonly costs: readonly RecurringCostEntry[];
};

export const listRecurringCosts = (deps: RecurringCostDeps) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    const today = PlainDate.fromInstant(deps.clock.now());
    const costs = await deps.recurringCosts.list();
    return Result.ok({ today, costs } satisfies RecurringCostList);
  });

export const exportRecurringCosts = (deps: RecurringCostDeps) =>
  Result.gen(async function* () {
    const { today, costs } = yield* Result.await(listRecurringCosts(deps));
    return Result.ok(renderRecurringCosts(costs, today));
  });

export const updateRecurringCosts = (
  deps: RecurringCostDeps,
  inputs: readonly RecurringCostInput[],
) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    const now = deps.clock.now();
    const { costs, revision } = await deps.recurringCosts.snapshot();
    const writes = yield* planRecurringCostUpdate(costs, inputs, now);
    const saved = yield* Result.await(deps.recurringCosts.save(writes, revision));
    return Result.ok({
      today: PlainDate.fromInstant(now),
      costs: saved,
    } satisfies RecurringCostList);
  });
