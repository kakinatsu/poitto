import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { CostLineInput as LineRequest } from "../../contract/cost-line";
import { UndoLastSettlementRequest } from "../../contract/settlement";
import {
  CompleteSettlementRequest,
  SettlementStepParams,
  StartSettlementRequest,
  UpdateSettlementStep1Request,
  UpdateSettlementStep2Request,
  UpdateSettlementStep3Request,
} from "../../contract/settlement-draft";
import {
  completeSettlement,
  undoLastSettlement,
} from "../../usecase/settlement/settlement-completion";
import {
  getSettlementDraft,
  type SettlementDeps,
  startSettlement,
} from "../../usecase/settlement/settlement-draft";
import {
  type Step2LineInput,
  updateStep1,
  updateStep2,
  updateStep3,
} from "../../usecase/settlement/settlement-step";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { completedSettlementResponse, settlementDraftResponse } from "../settlement-response";
import { toAmount, toId, toText } from "../to-domain";

const lineInput = (input: LineRequest): Step2LineInput => {
  switch (input.kind) {
    case "recurring_cost":
      return {
        kind: input.kind,
        recurringCostId: toId<"RecurringCost">(input.recurringCostId),
        amount:
          input.amount.entry === "manual"
            ? { entry: "manual", value: toAmount(input.amount.value) }
            : { entry: "master" },
      };
    case "adhoc":
      return { kind: input.kind, name: toText(input.name), amount: toAmount(input.amount) };
  }
};

// Hono RPC に本文の型を公開し、パスで選んだステップとの組み合わせは下で検証する。
const stepRequest = z.union([
  UpdateSettlementStep1Request,
  UpdateSettlementStep2Request,
  UpdateSettlementStep3Request,
]);

export const settlementDraftRoutes = (deps: SettlementDeps) =>
  new Hono()
    .post(
      "/settlement/draft/complete",
      zValidator("json", CompleteSettlementRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const completed = await completeSettlement(deps, c.req.valid("json").acknowledged);
        return completed.isOk()
          ? c.json(completedSettlementResponse(completed.value), 200)
          : fail(c, toFailure(completed.error));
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
        const step = c.req.valid("param").step;
        const raw = c.req.valid("json");
        switch (step) {
          case "1": {
            const parsed = UpdateSettlementStep1Request.safeParse(raw);
            if (!parsed.success) return fail(c, invalidRequest(parsed.error));
            const r = await updateStep1(deps, {
              salary: toAmount(parsed.data.salary),
              extraIncome: toAmount(parsed.data.extraIncome),
              extraIncomeMemo:
                parsed.data.extraIncomeMemo === null ? null : toText(parsed.data.extraIncomeMemo),
            });
            return r.isOk()
              ? c.json(settlementDraftResponse(r.value), 200)
              : fail(c, toFailure(r.error));
          }
          case "2": {
            const parsed = UpdateSettlementStep2Request.safeParse(raw);
            if (!parsed.success) return fail(c, invalidRequest(parsed.error));
            const r = await updateStep2(deps, parsed.data.lines.map(lineInput));
            return r.isOk()
              ? c.json(settlementDraftResponse(r.value), 200)
              : fail(c, toFailure(r.error));
          }
          case "3": {
            const parsed = UpdateSettlementStep3Request.safeParse(raw);
            if (!parsed.success) return fail(c, invalidRequest(parsed.error));
            const r = await updateStep3(deps, {
              main: toAmount(parsed.data.main),
              debit: toAmount(parsed.data.debit),
              suica: toAmount(parsed.data.suica),
              paypay: toAmount(parsed.data.paypay),
              cash: toAmount(parsed.data.cash),
              cards: parsed.data.cards.map((card) => ({
                cardId: toId<"Card">(card.cardId),
                unpaid: toAmount(card.unpaid),
              })),
            });
            return r.isOk()
              ? c.json(settlementDraftResponse(r.value), 200)
              : fail(c, toFailure(r.error));
          }
        }
      },
    );
