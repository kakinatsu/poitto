import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  ListBudgetBoxesResponse,
  UpdateBudgetBoxesRequest,
  UpdateBudgetBoxesResponse,
} from "../../contract/budget-box";
import {
  type BudgetBoxDeps,
  listBudgetBoxes,
  updateBudgetBoxes,
} from "../../usecase/budget-box/budget-boxes";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toAmount, toId, toText } from "../to-domain";
import { budgetBoxResponse } from "../to-response";

/** GET・PUT /api/budget-boxes（domain-design §7.1） */
export const budgetBoxRoutes = (deps: BudgetBoxDeps) =>
  new Hono()
    .get(
      "/budget-boxes",
      documented("予算の枠の一覧", {
        status: 200,
        description: "予算の枠の一覧",
        schema: ListBudgetBoxesResponse,
      }),
      async (c) => {
        const result = await listBudgetBoxes(deps);
        return result.isOk()
          ? c.json({ budgetBoxes: result.value.map(budgetBoxResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/budget-boxes",
      documented("予算の枠の一覧を更新する", {
        status: 200,
        description: "更新後の一覧",
        schema: UpdateBudgetBoxesResponse,
      }),
      validator("json", UpdateBudgetBoxesRequest, onInvalid),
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
