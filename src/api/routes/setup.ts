import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { SetUpRequest } from "../../contract/setup";
import { type SetUpDeps, setUp } from "../../usecase/setup/set-up";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toAmount, toDayOfMonth } from "../to-domain";
import { setUpResponse } from "../to-response";

/** POST /api/setup（要件 §5.9） */
export const setupRoutes = (deps: SetUpDeps) =>
  new Hono().post(
    "/setup",
    zValidator("json", SetUpRequest, (r, c) =>
      r.success ? undefined : fail(c, invalidRequest(r.error)),
    ),
    async (c) => {
      const body = c.req.valid("json");
      const result = await setUp(deps, {
        payday: toDayOfMonth(body.payday),
        defaultSalary: toAmount(body.defaultSalary),
        variableBudget: toAmount(body.variableBudget),
        debitOpeningBalance:
          body.debitOpeningBalance === undefined ? null : toAmount(body.debitOpeningBalance),
      });
      return result.isOk()
        ? c.json(setUpResponse(result.value), 201)
        : fail(c, toFailure(result.error));
    },
  );
