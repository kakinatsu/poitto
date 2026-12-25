import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  ListRecurringCostsResponse,
  RecurringCostsMarkdownResponse,
  UpdateRecurringCostsRequest,
  UpdateRecurringCostsResponse,
} from "../../contract/recurring-cost";
import {
  exportRecurringCosts,
  listRecurringCosts,
  type RecurringCostDeps,
  updateRecurringCosts,
} from "../../usecase/recurring-cost/recurring-costs";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toRecurringCostInput } from "../to-domain";
import { recurringCostResponse } from "../to-response";

export const recurringCostRoutes = (deps: RecurringCostDeps) =>
  new Hono()
    .get(
      "/recurring-costs",
      documented("定期支出の一覧", {
        status: 200,
        description: "定期支出の一覧",
        schema: ListRecurringCostsResponse,
      }),
      async (c) => {
        const result = await listRecurringCosts(deps);
        return result.isOk()
          ? c.json({ recurringCosts: result.value.map(recurringCostResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    )
    .get(
      "/recurring-costs/markdown",
      documented("定期支出マスタを Markdown で出力する", {
        status: 200,
        description: "定期支出マスタの Markdown",
        schema: RecurringCostsMarkdownResponse,
      }),
      async (c) => {
        const result = await exportRecurringCosts(deps);
        return result.isOk()
          ? c.json({ markdown: result.value }, 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/recurring-costs",
      documented("定期支出の一覧を更新する", {
        status: 200,
        description: "更新後の一覧",
        schema: UpdateRecurringCostsResponse,
      }),
      validator("json", UpdateRecurringCostsRequest, onInvalid),
      async (c) => {
        const inputs = c.req.valid("json").recurringCosts.map(toRecurringCostInput);
        const result = await updateRecurringCosts(deps, inputs);
        return result.isOk()
          ? c.json({ recurringCosts: result.value.map(recurringCostResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    );
