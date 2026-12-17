import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  ListCategoriesResponse,
  UpdateCategoriesRequest,
  UpdateCategoriesResponse,
} from "../../contract/category";
import {
  type CategoryDeps,
  listCategories,
  updateCategories,
} from "../../usecase/category/categories";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toId, toText } from "../to-domain";
import { categoryResponse } from "../to-response";

/** GET・PUT /api/categories（要件 §5.4、domain-design §7.1） */
export const categoryRoutes = (deps: CategoryDeps) =>
  new Hono()
    .get(
      "/categories",
      documented("カテゴリの一覧", {
        status: 200,
        description: "カテゴリの一覧",
        schema: ListCategoriesResponse,
      }),
      async (c) => {
        const result = await listCategories(deps);
        return result.isOk()
          ? c.json({ categories: result.value.map(categoryResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/categories",
      documented("カテゴリの一覧を更新する", {
        status: 200,
        description: "更新後の一覧",
        schema: UpdateCategoriesResponse,
      }),
      validator("json", UpdateCategoriesRequest, onInvalid),
      async (c) => {
        const body = c.req.valid("json");
        const result = await updateCategories(
          deps,
          body.categories.map((input) => ({
            id: input.id === null ? null : toId<"Category">(input.id),
            name: toText(input.name),
            budgetBoxId: toId<"BudgetBox">(input.budgetBoxId),
            archived: input.archived,
          })),
        );
        return result.isOk()
          ? c.json({ categories: result.value.map(categoryResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    );
