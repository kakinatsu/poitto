import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  CheckTransferParams,
  CheckTransferRequest,
  CheckTransferResponse,
  ListSettlementsResponse,
} from "../../contract/settlement";
import {
  checkTransfer,
  listSettlements,
  type SettlementHistoryDeps,
} from "../../usecase/settlement/settlement-history";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { completedSettlementResponse, transferResponse } from "../settlement-response";
import { toId } from "../to-domain";

export const settlementHistoryRoutes = (deps: SettlementHistoryDeps) =>
  new Hono()
    .get(
      "/settlements",
      documented("精算の履歴", {
        status: 200,
        description: "完了した精算の一覧",
        schema: ListSettlementsResponse,
      }),
      async (c) => {
        const result = await listSettlements(deps);
        return result.isOk()
          ? c.json(
              {
                settlements: result.value.settlements.map(completedSettlementResponse),
                fromSavingsTotal: result.value.fromSavingsTotal,
              },
              200,
            )
          : fail(c, toFailure(result.error));
      },
    )
    .patch(
      "/settlements/:id/transfers/:transferId",
      documented("振替を実行済みにする・戻す", {
        status: 200,
        description: "更新後の振替",
        schema: CheckTransferResponse,
      }),
      validator("param", CheckTransferParams, onInvalid),
      validator("json", CheckTransferRequest, onInvalid),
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
