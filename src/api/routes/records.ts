import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { EditExpenseRequest, ExpenseParams } from "../../contract/expense";
import {
  deleteExpense,
  editExpense,
  listExpenses,
  type RecordDeps,
} from "../../usecase/expense/manage-records";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toAmount, toId, toPlainDate, toText } from "../to-domain";
import { expenseResponse } from "../to-response";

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
          ...(body.amount === undefined ? {} : { amount: toAmount(body.amount) }),
          ...(body.pointsUsed === undefined ? {} : { pointsUsed: toAmount(body.pointsUsed) }),
          ...(body.occurredOn === undefined ? {} : { occurredOn: toPlainDate(body.occurredOn) }),
          ...(body.memo === undefined
            ? {}
            : { memo: body.memo === null ? null : toText(body.memo) }),
          ...(body.categoryId === undefined
            ? {}
            : { categoryId: toId<"Category">(body.categoryId) }),
        });
        return r.isOk() ? c.json(expenseResponse(r.value)) : fail(c, toFailure(r.error));
      },
    );
