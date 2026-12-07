import { Result } from "better-result";
import {
  type Category,
  type CategoryInput,
  type CategoryUpdateError,
  planCategoryUpdate,
} from "../../domain/category/category";
import type { CategoryRepository, Clock, SetupRepository } from "../ports";
import { type NotSetUp, requireSetup } from "../setup/require-setup";

export type CategoryDeps = {
  readonly setup: SetupRepository;
  readonly categories: CategoryRepository;
  readonly clock: Clock;
};

/** カテゴリの一覧（GET /api/categories）。アーカイブ済みを含む */
export const listCategories = (
  deps: Omit<CategoryDeps, "clock">,
): Promise<Result<readonly Category[], NotSetUp>> =>
  Result.gen(async function* () {
    yield* Result.await(requireSetup(deps.setup));
    return Result.ok(await deps.categories.list());
  });

/** カテゴリの一覧の更新（PUT /api/categories、要件 §5.4、domain-design §7.1） */
export const updateCategories = (
  deps: CategoryDeps,
  inputs: readonly CategoryInput[],
): Promise<Result<readonly Category[], NotSetUp | CategoryUpdateError>> =>
  Result.gen(async function* () {
    const { settings } = yield* Result.await(requireSetup(deps.setup));
    const current = await deps.categories.list();
    const writes = yield* planCategoryUpdate(
      current,
      inputs,
      settings.shortcutDefaultCategoryId,
      deps.clock.now(),
    );
    return Result.ok(await deps.categories.save(writes));
  });
