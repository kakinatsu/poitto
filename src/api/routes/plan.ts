import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  GetPlanResponse,
  PreviewPlanRequest,
  PreviewPlanResponse,
  UpdatePlanRequest,
  UpdatePlanResponse,
} from "../../contract/plan";
import { getPlan, type PlanDeps, previewPlan, updatePlan } from "../../usecase/plan/monthly-plan";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toAmount, toId } from "../to-domain";
import { planResponse } from "../to-response";

/** GET /api/plan・POST /api/plan/preview・PUT /api/plan（Issue #192） */
export const planRoutes = (deps: PlanDeps) =>
  new Hono()
    .get(
      "/plan",
      documented("1か月の計画", {
        status: 200,
        description: "保存済みの値での 1か月の計画と前回の実績",
        schema: GetPlanResponse,
      }),
      async (c) => {
        const result = await getPlan(deps);
        return result.isOk()
          ? c.json(planResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    )
    .post(
      "/plan/preview",
      documented("1か月の計画を保存せずに計算する", {
        status: 200,
        description: "編集中の給料と枠の額での計算結果",
        schema: PreviewPlanResponse,
      }),
      validator("json", PreviewPlanRequest, onInvalid),
      async (c) => {
        const body = c.req.valid("json");
        const result = await previewPlan(deps, {
          defaultSalary: toAmount(body.defaultSalary),
          budgetBoxes: body.budgetBoxes.map((input) => ({
            id: toId<"BudgetBox">(input.id),
            amount: toAmount(input.amount),
          })),
        });
        return result.isOk()
          ? c.json(planResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/plan",
      documented("1か月の計画を保存する", {
        status: 200,
        description: "保存後の 1か月の計画",
        schema: UpdatePlanResponse,
      }),
      validator("json", UpdatePlanRequest, onInvalid),
      async (c) => {
        const body = c.req.valid("json");
        const result = await updatePlan(deps, {
          defaultSalary: toAmount(body.defaultSalary),
          budgetBoxes: body.budgetBoxes.map((input) => ({
            id: toId<"BudgetBox">(input.id),
            amount: toAmount(input.amount),
          })),
        });
        return result.isOk()
          ? c.json(planResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    );
