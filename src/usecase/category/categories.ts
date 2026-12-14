import { Result } from "better-result";
import {
  type Category,
  type CategoryInput,
  type CategoryUpdateError,
  planCategoryUpdate,
} from "../../domain/category/category";
import type {
  BudgetBoxRepository,
  CategoriesChanged,
  CategoryRepository,
  Clock,
  SetupRepository,
  ShortcutDefaultCategoryArchived,
} from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type CategoryDeps = {
  readonly setup: SetupRepository;
  readonly budgetBoxes: BudgetBoxRepository;
  readonly categories: CategoryRepository;
  readonly clock: Clock;
};

/** カテゴリの一覧（GET /api/categories）。アーカイブ済みを含む */
export const listCategories = (
  deps: Omit<CategoryDeps, "clock" | "budgetBoxes">,
): Promise<Result<readonly Category[], NotSetUp>> =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.categories.list());
  });

/** カテゴリの一覧の更新（PUT /api/categories、要件 §5.4、domain-design §7.1） */
export const updateCategories = (
  deps: CategoryDeps,
  inputs: readonly CategoryInput[],
): Promise<
  Result<
    readonly Category[],
    NotSetUp | CategoryUpdateError | CategoriesChanged | ShortcutDefaultCategoryArchived
  >
> =>
  Result.gen(async function* () {
    const { settings } = yield* Result.await(requireSetup(deps.setup));
    const [current, boxes] = await Promise.all([
      deps.categories.snapshot(),
      deps.budgetBoxes.list(),
    ]);
    const writes = yield* planCategoryUpdate(
      current.categories,
      inputs,
      boxes.map((b) => b.id),
      settings.shortcutDefaultCategoryId,
      deps.clock.now(),
    );
    const saved = yield* Result.await(deps.categories.save(writes, current.revision));
    return Result.ok(saved);
  });
