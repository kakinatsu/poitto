import { Hono } from "hono";
import { GetDashboardResponse } from "../../contract/dashboard";
import { type DashboardDeps, getDashboard } from "../../usecase/dashboard/get-dashboard";
import { toFailure } from "../error-response";
import { documented } from "../openapi";
import { fail } from "../respond";
import { dashboardResponse } from "../to-response";

/** GET /api/dashboard（要件 §5.1） */
export const dashboardRoutes = (deps: DashboardDeps) =>
  new Hono().get(
    "/dashboard",
    documented("ダッシュボード", {
      status: 200,
      description: "今のサイクルの枠と残り",
      schema: GetDashboardResponse,
    }),
    async (c) => {
      const result = await getDashboard(deps);
      return result.isOk()
        ? c.json(dashboardResponse(result.value), 200)
        : fail(c, toFailure(result.error));
    },
  );
