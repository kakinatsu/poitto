import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { UpdateRecurringCostsRequest } from "../../contract/recurring-cost";
import {
  listRecurringCosts,
  type RecurringCostDeps,
  updateRecurringCosts,
} from "../../usecase/recurring-cost/recurring-costs";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toRecurringCostInput } from "../to-domain";
import { recurringCostResponse } from "../to-response";

export const recurringCostRoutes = (deps: RecurringCostDeps) =>
  new Hono()
    .get("/recurring-costs", async (c) => {
      const result = await listRecurringCosts(deps);
      return result.isOk()
        ? c.json({ recurringCosts: result.value.map(recurringCostResponse) }, 200)
        : fail(c, toFailure(result.error));
    })
    .put(
      "/recurring-costs",
      zValidator("json", UpdateRecurringCostsRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const inputs = c.req.valid("json").recurringCosts.map(toRecurringCostInput);
        const result = await updateRecurringCosts(deps, inputs);
        return result.isOk()
          ? c.json({ recurringCosts: result.value.map(recurringCostResponse) }, 200)
          : fail(c, toFailure(result.error));
      },
    );
