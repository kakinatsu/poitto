import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { RecordExpenseRequest } from "../../contract/expense";
import { type RecordExpenseDeps, recordExpense } from "../../usecase/expense/record-expense";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toId, toPlainDate, toPositiveAmount, toText } from "../to-domain";
import { expenseResponse } from "../to-response";

/** POST /api/expenses（要件 §5.2） */
export const expenseRoutes = (deps: RecordExpenseDeps) =>
  new Hono().post(
    "/expenses",
    zValidator("json", RecordExpenseRequest, (r, c) =>
      r.success ? undefined : fail(c, invalidRequest(r.error)),
    ),
    async (c) => {
      const body = c.req.valid("json");
      const result = await recordExpense(deps, {
        amount: toPositiveAmount(body.amount),
        categoryId: toId<"Category">(body.categoryId),
        paymentKind: body.paymentKind ?? null,
        occurredOn: body.occurredOn === undefined ? null : toPlainDate(body.occurredOn),
        memo: body.memo === undefined || body.memo === null ? null : toText(body.memo),
        source: "web",
      });
      return result.isOk()
        ? c.json(expenseResponse(result.value), 201)
        : fail(c, toFailure(result.error));
    },
  );
