import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { StatementQuery } from "../../contract/statement";
import { exportStatement } from "../../usecase/statement/export-statement";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toId } from "../to-domain";

export const statementRoutes = (deps: Parameters<typeof exportStatement>[0]) =>
  new Hono().get(
    "/statement",
    zValidator("query", StatementQuery, (r, c) =>
      r.success ? undefined : fail(c, invalidRequest(r.error)),
    ),
    async (c) => {
      const result = await exportStatement(deps, toId<"Cycle">(c.req.valid("query").cycleId));
      return result.isOk()
        ? c.json({ markdown: result.value }, 200)
        : fail(c, toFailure(result.error));
    },
  );
