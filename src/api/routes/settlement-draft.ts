import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { CostLineInput as LineRequest } from "../../contract/cost-line";
import { CompleteSettlementResponse, UndoLastSettlementRequest } from "../../contract/settlement";
import {
  CompleteSettlementRequest,
  SettlementStepParams,
  StartSettlementRequest,
  UpdateSettlementStep1Request,
  UpdateSettlementStep2Request,
  UpdateSettlementStep3Request,
  UpdateSettlementStep4Request,
} from "../../contract/settlement-draft";
import {
  completeSettlement,
  undoLastSettlement,
} from "../../usecase/settlement/settlement-completion";
import {
  getSettlementDraft,
  type SettlementDeps,
  startSettlement,
  updateSettlementStep,
} from "../../usecase/settlement/settlement-draft";
import type { CostLineInput, DraftStepInput } from "../../usecase/settlement/settlement-step";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { costLine, settlementDraftResponse } from "../settlement-response";
import { toAmount, toBoundedAmount, toId, toText } from "../to-domain";

const lineInput = (input: LineRequest): CostLineInput => {
  switch (input.kind) {
    case "recurring_cost":
      return {
        kind: input.kind,
        id: toId<"RecurringCost">(input.recurringCostId),
        amount: input.amount.entry === "manual" ? toAmount(input.amount.value) : null,
      };
    case "adhoc":
      return { kind: input.kind, name: toText(input.name), amount: toAmount(input.amount) };
    case "pre_start":
      return { kind: input.kind, amount: input.amount === null ? null : toAmount(input.amount) };
  }
};

// Hono RPC に本文の型を公開し、パスで選んだステップとの組み合わせは下で検証する。
const stepRequest = z.union([
  UpdateSettlementStep1Request,
  UpdateSettlementStep2Request,
  UpdateSettlementStep3Request,
  UpdateSettlementStep4Request,
]);

const stepInput = (step: SettlementStepParams["step"], raw: unknown) => {
  switch (step) {
    case "1": {
      const parsed = UpdateSettlementStep1Request.safeParse(raw);
      return parsed.success
        ? ({
            success: true,
            data: {
              step: 1,
              salary: toAmount(parsed.data.salary),
              extraIncome: toAmount(parsed.data.extraIncome),
              extraIncomeMemo:
                parsed.data.extraIncomeMemo === null ? null : toText(parsed.data.extraIncomeMemo),
            } satisfies DraftStepInput,
          } as const)
        : parsed;
    }
    case "2": {
      const parsed = UpdateSettlementStep2Request.safeParse(raw);
      return parsed.success
        ? ({
            success: true,
            data: { step: 2, inputs: parsed.data.lines.map(lineInput) } satisfies DraftStepInput,
          } as const)
        : parsed;
    }
    case "3": {
      const parsed = UpdateSettlementStep3Request.safeParse(raw);
      return parsed.success
        ? ({
            success: true,
            data: {
              step: 3,
              balance: toAmount(parsed.data.debitActualBalance),
            } satisfies DraftStepInput,
          } as const)
        : parsed;
    }
    case "4": {
      const parsed = UpdateSettlementStep4Request.safeParse(raw);
      return parsed.success
        ? ({
            success: true,
            data: {
              step: 4,
              recordedTotal: toBoundedAmount(parsed.data.recordedTotal),
              actual: toBoundedAmount(parsed.data.externalActual),
            } satisfies DraftStepInput,
          } as const)
        : parsed;
    }
  }
};

export const settlementDraftRoutes = (deps: SettlementDeps) =>
  new Hono()
    .post(
      "/settlement/draft/complete",
      zValidator("json", CompleteSettlementRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const completed = await completeSettlement(deps, c.req.valid("json").acknowledged);
        if (completed.isErr()) return fail(c, toFailure(completed.error));
        const { draft, ready, result, transferIds, now, recordedTotal } = completed.value;
        const { transfers, ...summary } = result;
        return c.json(
          CompleteSettlementResponse.parse({
            id: draft.id,
            cycleId: draft.cycleId,
            completedAt: new Date(now).toISOString(),
            input: {
              salary: ready.salary,
              extraIncome: ready.extraIncome,
              extraIncomeMemo: draft.extraIncomeMemo,
              costLines: draft.costLines
                .map(costLine)
                .flatMap((line) =>
                  line.state === "confirmed"
                    ? [{ source: line.source, name: line.name, amount: line.amount }]
                    : [],
                ),
              debitActualBalance: ready.debitActualBalance,
              external: { recordedTotal, actual: ready.externalActual },
              nextVariableBudget: ready.nextVariableBudget,
            },
            result: summary,
            transfers: transfers.map((transfer, i) => ({
              ...transfer,
              id: transferIds[i],
              checkedAt: null,
            })),
          }),
          200,
        );
      },
    )
    .post(
      "/settlements/latest/undo",
      zValidator("json", UndoLastSettlementRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const result = await undoLastSettlement(deps);
        return result.isOk()
          ? c.json(settlementDraftResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    )
    .get("/settlement/draft", async (c) => {
      const result = await getSettlementDraft(deps);
      return result.isOk()
        ? c.json(settlementDraftResponse(result.value), 200)
        : fail(c, toFailure(result.error));
    })
    .post(
      "/settlement/draft",
      zValidator("json", StartSettlementRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const result = await startSettlement(deps);
        return result.isOk()
          ? c.json(settlementDraftResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    )
    .put(
      "/settlement/draft/steps/:step",
      zValidator("param", SettlementStepParams, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      zValidator("json", stepRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const parsed = stepInput(c.req.valid("param").step, c.req.valid("json"));
        if (!parsed.success) {
          return fail(c, invalidRequest(parsed.error));
        }
        const result = await updateSettlementStep(deps, parsed.data);
        return result.isOk()
          ? c.json(settlementDraftResponse(result.value), 200)
          : fail(c, toFailure(result.error));
      },
    );
