import { Hono } from "hono";
import { validator } from "hono-openapi";
import { StatementQuery, StatementResponse } from "../../contract/statement";
import { exportStatement } from "../../usecase/statement/export-statement";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toId } from "../to-domain";

export const statementRoutes = (deps: Parameters<typeof exportStatement>[0]) =>
  new Hono().get(
    "/statement",
    documented("明細を Markdown で出力する", {
      status: 200,
      description: "明細",
      schema: StatementResponse,
    }),
    validator("query", StatementQuery, onInvalid),
    async (c) => {
      const result = await exportStatement(deps, toId<"Cycle">(c.req.valid("query").cycleId));
      return result.isOk()
        ? c.json({ markdown: result.value }, 200)
        : fail(c, toFailure(result.error));
    },
  );
