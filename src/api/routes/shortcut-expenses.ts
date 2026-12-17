import { Hono } from "hono";
import { validator } from "hono-openapi";
import { ShortcutExpenseRequest, ShortcutExpenseResponse } from "../../contract/shortcut";
import type { BaseExpenseDeps } from "../../usecase/expense/record-expense";
import { recordShortcutExpense } from "../../usecase/expense/record-shortcut-expense";
import { toFailure } from "../error-response";
import { documented, onInvalid } from "../openapi";
import { fail } from "../respond";
import { toPositiveAmount, toText } from "../to-domain";
import { expenseResponse } from "../to-response";

export const shortcutExpensePath = "/shortcut/expenses";

const optionalText = (input: string | null | undefined) => (input == null ? null : toText(input));

export const shortcutExpenseRoutes = (deps: BaseExpenseDeps) =>
  new Hono().post(
    shortcutExpensePath,
    documented(
      "ショートカットから支出を記録する",
      { status: 201, description: "記録した支出", schema: ShortcutExpenseResponse },
      {
        status: 200,
        description: "同じ clientRequestId で記録済みの支出（二重送信）",
        schema: ShortcutExpenseResponse,
      },
    ),
    validator("json", ShortcutExpenseRequest, onInvalid),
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
