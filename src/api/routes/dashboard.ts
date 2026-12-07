import { Hono } from "hono";
import { type DashboardDeps, getDashboard } from "../../usecase/dashboard/get-dashboard";
import { toFailure } from "../error-response";
import { fail } from "../respond";
import { dashboardResponse } from "../to-response";

/** GET /api/dashboard（要件 §5.1） */
export const dashboardRoutes = (deps: DashboardDeps) =>
  new Hono().get("/dashboard", async (c) => {
    const result = await getDashboard(deps);
    return result.isOk()
      ? c.json(dashboardResponse(result.value), 200)
      : fail(c, toFailure(result.error));
  });
