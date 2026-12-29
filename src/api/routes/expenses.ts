import { Hono } from "hono";
import { validator } from "hono-openapi";
import { RecordExpenseRequest, RecordExpenseResponse } from "../../contract/expense";
import { type RecordExpenseDeps, recordExpense } from "../../usecase/expense/record-expense";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toId, toPlainDate, toSpentAmount, toText } from "../to-domain";
import { recordedExpenseResponse } from "../to-response";

/** POST /api/expenses（要件 §5.2） */
export const expenseRoutes = (deps: RecordExpenseDeps) =>
  new Hono().post(
    "/expenses",
    documented("支出を記録する", {
      status: 201,
      description: "記録した支出",
      schema: RecordExpenseResponse,
    }),
    validator("json", RecordExpenseRequest, onInvalid),
    async (c) => {
      const body = c.req.valid("json");
      const result = await recordExpense(deps, {
        spent: toSpentAmount(body.amount, body.pointsUsed ?? 0),
        categoryId: toId<"Category">(body.categoryId),
        occurredOn: body.occurredOn === undefined ? null : toPlainDate(body.occurredOn),
        memo: body.memo === undefined || body.memo === null ? null : toText(body.memo),
        fromSavings: body.fromSavings ?? false,
        source: "web",
      });
      return result.isOk()
        ? c.json(recordedExpenseResponse(result.value), 201)
        : fail(c, toFailure(result.error));
    },
  );
