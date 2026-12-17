import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { CheckTransferParams, CheckTransferRequest } from "../../contract/settlement";
import {
  checkTransfer,
  listSettlements,
  type SettlementHistoryDeps,
} from "../../usecase/settlement/settlement-history";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { completedSettlementResponse, transferResponse } from "../settlement-response";
import { toId } from "../to-domain";

export const settlementHistoryRoutes = (deps: SettlementHistoryDeps) =>
  new Hono()
    .get("/settlements", async (c) => {
      const result = await listSettlements(deps);
      return result.isOk()
        ? c.json({ settlements: result.value.map(completedSettlementResponse) }, 200)
        : fail(c, toFailure(result.error));
    })
    .patch(
      "/settlements/:id/transfers/:transferId",
      zValidator("param", CheckTransferParams, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      zValidator("json", CheckTransferRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const { id, transferId } = c.req.valid("param");
        const result = await checkTransfer(
          deps,
          toId<"Settlement">(id),
          toId<"Transfer">(transferId),
          c.req.valid("json").checked,
        );
        if (result.isErr()) return fail(c, toFailure(result.error));
        const saved = result.value;
        return typeof saved === "string"
          ? fail(c, toFailure({ type: "RecordNotFound", resource: saved }))
          : c.json(transferResponse(saved), 200);
      },
    );
