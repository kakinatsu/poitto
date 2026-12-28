import { Hono } from "hono";
import { validator } from "hono-openapi";
import {
  EditExpenseRequest,
  EditExpenseResponse,
  ExpenseParams,
  ListExpensesResponse,
} from "../../contract/expense";
import {
  deleteExpense,
  editExpense,
  listExpenses,
  type RecordDeps,
} from "../../usecase/expense/manage-records";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toAmount, toId, toPlainDate, toText } from "../to-domain";
import { expenseResponse } from "../to-response";

export const recordRoutes = (deps: RecordDeps) =>
  new Hono()
    .get(
      "/expenses",
      documented("今のサイクルの支出の一覧", {
        status: 200,
        description: "支出の一覧",
        schema: ListExpensesResponse,
      }),
      async (c) => {
        const r = await listExpenses(deps);
        return r.isOk()
          ? c.json({ expenses: r.value.map(expenseResponse) })
          : fail(c, toFailure(r.error));
      },
    )
    .delete(
      "/expenses/:id",
      documented("支出を削除する", { status: 204, description: "削除した" }),
      validator("param", ExpenseParams, onInvalid),
      async (c) => {
        const r = await deleteExpense(deps, toId<"Expense">(c.req.valid("param").id));
        return r.isOk() ? c.body(null, 204) : fail(c, toFailure(r.error));
      },
    )
    .patch(
      "/expenses/:id",
      documented("支出を修正する", {
        status: 200,
        description: "修正後の支出",
        schema: EditExpenseResponse,
      }),
      validator("param", ExpenseParams, onInvalid),
      validator("json", EditExpenseRequest, onInvalid),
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
          ...(body.fromSavings === undefined ? {} : { fromSavings: body.fromSavings }),
        });
        return r.isOk() ? c.json(expenseResponse(r.value)) : fail(c, toFailure(r.error));
      },
    );
