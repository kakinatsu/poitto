import { Result } from "better-result";
import { PlainDate } from "../../domain/calendar/plain-date";
import {
  planRecurringCostUpdate,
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

export const listRecurringCosts = (deps: RecurringCostDeps) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.recurringCosts.list());
  });

export const exportRecurringCosts = (deps: RecurringCostDeps) =>
  Result.gen(async function* () {
    const costs = yield* Result.await(listRecurringCosts(deps));
    return Result.ok(renderRecurringCosts(costs, PlainDate.fromInstant(deps.clock.now())));
  });

export const updateRecurringCosts = (
  deps: RecurringCostDeps,
  inputs: readonly RecurringCostInput[],
) =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    const { costs, revision } = await deps.recurringCosts.snapshot();
    const writes = yield* planRecurringCostUpdate(costs, inputs, deps.clock.now());
    return Result.ok(yield* Result.await(deps.recurringCosts.save(writes, revision)));
  });
