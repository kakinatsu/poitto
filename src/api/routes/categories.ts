import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { UpdateCategoriesRequest } from "../../contract/category";
import {
  type CategoryDeps,
  listCategories,
  updateCategories,
} from "../../usecase/category/categories";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toAmount, toId, toText } from "../to-domain";
import { categoryResponse } from "../to-response";

/** GET・PUT /api/categories（要件 §5.4、domain-design §7.1） */
export const categoryRoutes = (deps: CategoryDeps) =>
  new Hono()
    .get("/categories", async (c) => {
      const result = await listCategories(deps);
      return result.isOk()
        ? c.json({ categories: result.value.map(categoryResponse) }, 200)
        : fail(c, toFailure(result.error));
    })
    .put(
      "/categories",
      zValidator("json", UpdateCategoriesRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const body = c.req.valid("json");
        const result = await updateCategories(
          deps,
          body.categories.map((input) => ({
            id: input.id === null ? null : toId<"Category">(input.id),
            name: toText(input.name),
            defaultPaymentKind: input.defaultPaymentKind,
            cycleLimit: input.cycleLimit === null ? null : toAmount(input.cycleLimit),
            countsTowardDailyCap: input.countsTowardDailyCap,
            archived: input.archived,
          })),
        );
        return result.isOk()
          ? c.json({ categories: result.value.map(categoryResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    );
