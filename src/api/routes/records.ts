import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { EditExpenseRequest, ExpenseParams } from "../../contract/expense";
import { EditTopUpRequest, RecordTopUpRequest, TopUpParams } from "../../contract/top-up";
import { PlainDate } from "../../domain/calendar/plain-date";
import type { DebitTopUp } from "../../domain/expense/expense";
import {
  deleteExpense,
  deleteTopUp,
  editExpense,
  editTopUp,
  listExpenses,
  listTopUps,
  type RecordDeps,
  recordTopUp,
} from "../../usecase/expense/manage-records";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toId, toPlainDate, toPositiveAmount, toText } from "../to-domain";
import { expenseResponse } from "../to-response";

const topUpResponse = ({ id, amount, occurredOn, memo, createdAt }: DebitTopUp) => ({
  id,
  amount,
  memo,
  createdAt: new Date(createdAt).toISOString(),
  occurredOn: PlainDate.toIsoString(occurredOn),
});
const patchFields = (body: EditTopUpRequest) => ({
  ...(body.amount === undefined ? {} : { amount: toPositiveAmount(body.amount) }),
  ...(body.occurredOn === undefined ? {} : { occurredOn: toPlainDate(body.occurredOn) }),
  ...(body.memo === undefined ? {} : { memo: body.memo === null ? null : toText(body.memo) }),
});
export const recordRoutes = (deps: RecordDeps) =>
  new Hono()
    .get("/expenses", async (c) => {
      const r = await listExpenses(deps);
      return r.isOk()
        ? c.json({ expenses: r.value.map(expenseResponse) })
        : fail(c, toFailure(r.error));
    })
    .delete(
      "/expenses/:id",
      zValidator("param", ExpenseParams, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const r = await deleteExpense(deps, toId<"Expense">(c.req.valid("param").id));
        return r.isOk() ? c.body(null, 204) : fail(c, toFailure(r.error));
      },
    )
    .patch(
      "/expenses/:id",
      zValidator("param", ExpenseParams, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      zValidator("json", EditExpenseRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const body = c.req.valid("json");
        const r = await editExpense(deps, toId<"Expense">(c.req.valid("param").id), {
          ...patchFields(body),
          ...(body.categoryId === undefined
            ? {}
            : { categoryId: toId<"Category">(body.categoryId) }),
          ...(body.paymentKind === undefined ? {} : { paymentKind: body.paymentKind }),
        });
        return r.isOk() ? c.json(expenseResponse(r.value)) : fail(c, toFailure(r.error));
      },
    )
    .get("/top-ups", async (c) => {
      const r = await listTopUps(deps);
      return r.isOk()
        ? c.json({ topUps: r.value.map(topUpResponse) })
        : fail(c, toFailure(r.error));
    })
    .delete(
      "/top-ups/:id",
      zValidator("param", TopUpParams, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const r = await deleteTopUp(deps, toId<"DebitTopUp">(c.req.valid("param").id));
        return r.isOk() ? c.body(null, 204) : fail(c, toFailure(r.error));
      },
    )
    .patch(
      "/top-ups/:id",
      zValidator("param", TopUpParams, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      zValidator("json", EditTopUpRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const body = c.req.valid("json");
        const r = await editTopUp(deps, toId<"DebitTopUp">(c.req.valid("param").id), {
          ...patchFields(body),
        });
        return r.isOk() ? c.json(topUpResponse(r.value)) : fail(c, toFailure(r.error));
      },
    )
    .post(
      "/top-ups",
      zValidator("json", RecordTopUpRequest, (r, c) =>
        r.success ? undefined : fail(c, invalidRequest(r.error)),
      ),
      async (c) => {
        const body = c.req.valid("json");
        const r = await recordTopUp(deps, {
          ...patchFields(body),
          amount: toPositiveAmount(body.amount),
        });
        return r.isOk() ? c.json(topUpResponse(r.value), 201) : fail(c, toFailure(r.error));
      },
    );
