import { Result } from "better-result";
import {
  type Category,
  type CategoryInput,
  type CategoryUpdateError,
  planCategoryUpdate,
} from "../../domain/category/category";
import type { CategoriesChanged, CategoryRepository, Clock, SetupRepository } from "../ports";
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
): Promise<Result<readonly Category[], NotSetUp | CategoryUpdateError | CategoriesChanged>> =>
  Result.gen(async function* () {
    const { settings } = yield* Result.await(requireSetup(deps.setup));
    const current = await deps.categories.snapshot();
    const writes = yield* planCategoryUpdate(
      current.categories,
      inputs,
      settings.shortcutDefaultCategoryId,
      deps.clock.now(),
    );
    // 確かめた一覧（current）と書き込む時点の一覧が同じことは、保存のバッチの中で版を照合して確かめる。
    // 確かめてから書くまでの間に別の更新が入ると、使っているカテゴリの送り忘れや並び順の重複を見逃すため
    const saved = yield* Result.await(deps.categories.save(writes, current.revision));
    return Result.ok(saved);
  });
