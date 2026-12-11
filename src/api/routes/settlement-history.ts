import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  CheckTransferParams,
  CheckTransferRequest,
  CheckTransferResponse,
  ListSettlementsResponse,
} from "../../contract/settlement";
import type { SavedTransfer } from "../../usecase/ports";
import {
  checkTransfer,
  listSettlements,
  type SettlementHistoryDeps,
} from "../../usecase/settlement/settlement-history";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { confirmedCostLines } from "../settlement-response";
import { toId } from "../to-domain";

const transferResponse = (transfer: SavedTransfer) => ({
  ...transfer,
  checkedAt: transfer.checkedAt === null ? null : new Date(transfer.checkedAt).toISOString(),
});

export const settlementHistoryRoutes = (deps: SettlementHistoryDeps) =>
  new Hono()
    .get("/settlements", async (c) => {
      const result = await listSettlements(deps);
      if (result.isErr()) return fail(c, toFailure(result.error));
      const history = result.value;
      return c.json(
        ListSettlementsResponse.parse({
          settlements: history.map((entry) => ({
            ...entry,
            completedAt: new Date(entry.completedAt).toISOString(),
            input: { ...entry.input, costLines: confirmedCostLines(entry.input.costLines) },
            transfers: entry.transfers.map(transferResponse),
          })),
        }),
        200,
      );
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
          : c.json(CheckTransferResponse.parse(transferResponse(saved)), 200);
      },
    );
