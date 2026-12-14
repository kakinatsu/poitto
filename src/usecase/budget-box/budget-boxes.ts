import { Result } from "better-result";
import {
  type BudgetBox,
  type BudgetBoxInput,
  type BudgetBoxUpdateError,
  planBudgetBoxUpdate,
} from "../../domain/budget/budget-box";
import type { BudgetBoxesChanged, BudgetBoxRepository, SetupRepository } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type BudgetBoxDeps = {
  readonly setup: SetupRepository;
  readonly budgetBoxes: BudgetBoxRepository;
};

/** 予算の枠の一覧（GET /api/budget-boxes） */
export const listBudgetBoxes = (
  deps: BudgetBoxDeps,
): Promise<Result<readonly BudgetBox[], NotSetUp>> =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.budgetBoxes.list());
  });

/** 予算の枠の一覧の更新（PUT /api/budget-boxes、domain-design §7.1） */
export const updateBudgetBoxes = (
  deps: BudgetBoxDeps,
  inputs: readonly BudgetBoxInput[],
): Promise<Result<readonly BudgetBox[], NotSetUp | BudgetBoxUpdateError | BudgetBoxesChanged>> =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    const current = await deps.budgetBoxes.snapshot();
    const writes = yield* planBudgetBoxUpdate(current.boxes, inputs);
    return Result.ok(yield* Result.await(deps.budgetBoxes.save(writes, current.revision)));
  });
