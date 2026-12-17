import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { UpdateBudgetBoxesRequest } from "../../contract/budget-box";
import {
  type BudgetBoxDeps,
  listBudgetBoxes,
  updateBudgetBoxes,
} from "../../usecase/budget-box/budget-boxes";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toAmount, toId, toText } from "../to-domain";
import { budgetBoxResponse } from "../to-response";

/** GET・PUT /api/budget-boxes（domain-design §7.1） */
export const budgetBoxRoutes = (deps: BudgetBoxDeps) =>
  new Hono()
    .get("/budget-boxes", async (c) => {
      const result = await listBudgetBoxes(deps);
      return result.isOk()
        ? c.json({ budgetBoxes: result.value.map(budgetBoxResponse) }, 200)
        : fail(c, toFailure(result.error));
    })
    .put(
      "/budget-boxes",
      zValidator("json", UpdateBudgetBoxesRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const body = c.req.valid("json");
        const result = await updateBudgetBoxes(
          deps,
          body.budgetBoxes.map((input) => ({
            id: toId<"BudgetBox">(input.id),
            name: toText(input.name),
            amount: toAmount(input.amount),
          })),
        );
        return result.isOk()
          ? c.json({ budgetBoxes: result.value.map(budgetBoxResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    );
