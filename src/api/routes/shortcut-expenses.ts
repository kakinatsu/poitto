import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { ShortcutExpenseRequest } from "../../contract/shortcut";
import type { BaseExpenseDeps } from "../../usecase/expense/record-expense";
import { recordShortcutExpense } from "../../usecase/expense/record-shortcut-expense";
import { invalidRequest, toFailure } from "../error-response";
import { fail } from "../respond";
import { toPositiveAmount, toText } from "../to-domain";
import { expenseResponse } from "../to-response";

export const shortcutExpensePath = "/shortcut/expenses";

const optionalText = (input: string | null | undefined) => (input == null ? null : toText(input));

export const shortcutExpenseRoutes = (deps: BaseExpenseDeps) =>
  new Hono().post(
    shortcutExpensePath,
    zValidator("json", ShortcutExpenseRequest, (r, c) =>
      r.success ? undefined : fail(c, invalidRequest(r.error)),
    ),
    async (c) => {
      const body = c.req.valid("json");
      const result = await recordShortcutExpense(deps, {
        amount: toPositiveAmount(body.amount),
        category: optionalText(body.category),
        memo: optionalText(body.memo),
        clientRequestId: optionalText(body.clientRequestId),
      });
      if (result.isErr()) {
        return fail(c, toFailure(result.error));
      }
      const { expense, categoryName, duplicated } = result.value;
      return c.json(
        { expense: expenseResponse(expense), categoryName, duplicated },
        duplicated ? 200 : 201,
      );
    },
  );
