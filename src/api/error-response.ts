// 失敗から HTTP 応答への対応（domain-design §8）。default を書かない switch で、種類を足したときの書き漏れを lint で見つける
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ApiError, ErrorResponse } from "../contract/error";
import { PlainDate } from "../domain/calendar/plain-date";
import type { CategoryUpdateError } from "../domain/category/category";
import type { OccurredOnError } from "../domain/expense/occurred-on";
import type { ShortcutError } from "../domain/expense/shortcut-expense";
import type { RecurringCostUpdateError } from "../domain/recurring-cost/recurring-cost";
import type { CompletionError } from "../domain/settlement/ready-settlement";
import type { CalendarOutOfRange } from "../usecase/dashboard/get-dashboard";
import type { CategoryNotFound } from "../usecase/expense/record-expense";
import type {
  CategoriesChanged,
  RecurringCostsChanged,
  SettingsUpdateError,
} from "../usecase/ports";
import type { DraftError } from "../usecase/settlement/settlement-draft";
import type { NotSetUp } from "../usecase/setup/require-setup";

/** api が扱う、ユースケースの想定内の失敗 */
export type UsecaseError =
  | { readonly type: "CycleNotFound" }
  | {
      readonly type: "RecordNotFound";
      readonly resource: "expense" | "top_up" | "settlement" | "transfer";
    }
  | {
      readonly type: "AboveTotalLimit";
      readonly scope: "cycle_top_ups" | "cycle_expenses" | "week_expenses";
    }
  | NotSetUp
  | { readonly type: "AlreadySetUp" }
  | OccurredOnError
  | CategoryNotFound
  | ShortcutError
  | CategoryUpdateError
  | CategoriesChanged
  | CalendarOutOfRange
  | RecurringCostUpdateError
  | RecurringCostsChanged
  | SettingsUpdateError
  | DraftError
  | { readonly type: "NotLatest" | "NextCycleNotEmpty" | "CompleteConflict" | "UndoConflict" }
  | { readonly type: "SettlementNotReady"; readonly errors: readonly CompletionError[] };

export type Failure = { readonly status: ContentfulStatusCode; readonly body: ErrorResponse };

const failure = (status: ContentfulStatusCode, error: ApiError): Failure => ({
  status,
  body: { error },
});

export const internalError: Failure = failure(500, { type: "InternalError" });

/** Zod の検証の失敗（core の $ZodError も受け取れるよう、使う形だけを書く） */
type ValidationError = {
  readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[];
};

export const invalidRequest = (error: ValidationError): Failure =>
  failure(400, {
    type: "InvalidRequest",
    issues: error.issues.map((issue) => ({
      path: issue.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
      message: issue.message,
    })),
  });

/**
 * 本文が JSON として読めない（途中で切れた JSON・空の本文）。Hono の検証は Zod に渡す前にこれを 400 の例外にするので、
 * app.ts の onError で受け、契約どおり 400 InvalidRequest にそろえる
 */
export const malformedBody: Failure = failure(400, {
  type: "InvalidRequest",
  issues: [{ path: [], message: "本文が JSON として読めません" }],
});

export const toFailure = (error: UsecaseError): Failure => {
  switch (error.type) {
    case "CycleNotFound":
      return failure(404, { type: "NotFound", resource: "cycle" });
    case "NotSetUp":
      return failure(409, { type: "NotSetUp" });
    case "AlreadySetUp":
      return failure(409, { type: "AlreadySetUp" });
    case "OccurredOnOutOfRange":
      return failure(422, {
        type: "OccurredOnOutOfRange",
        earliest: PlainDate.toIsoString(error.earliest),
        latest: PlainDate.toIsoString(error.latest),
      });
    case "RecordNotFound":
      return failure(404, { type: "NotFound", resource: error.resource });
    case "CategoryNotFound":
      return failure(404, { type: "NotFound", resource: "category" });
    case "DefaultCategoryNotSet":
      return failure(422, { type: "DefaultCategoryNotSet" });
    case "CategoryArchived":
      return failure(422, { type: "CategoryArchived" });
    case "AboveTotalLimit":
      return failure(422, { type: "AboveTotalLimit", scope: error.scope });
    case "CategoryIdDuplicated":
      // 同じ id を 2 回送るのは要求の形の誤りなので、400 にする
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["categories"], message: `id ${error.id} が 2 回あります` }],
      });
    case "ActiveCategoryMissing":
      return failure(409, { type: "ActiveCategoryMissing", categoryId: error.id });
    case "CategoriesChanged":
      return failure(409, { type: "CategoriesChanged" });
    case "CategoryNameDuplicated":
      return failure(422, { type: "CategoryNameDuplicated", name: error.name });
    case "ShortcutDefaultCategoryArchived":
      return failure(422, { type: "ShortcutDefaultCategoryArchived" });
    case "RecurringCostNotFound":
      return failure(404, { type: "NotFound", resource: "recurring_cost" });
    case "RecurringCostIdDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["recurringCosts"], message: `id ${error.id} が 2 回あります` }],
      });
    case "ActiveRecurringCostMissing":
      return failure(409, { type: "ActiveRecurringCostMissing", recurringCostId: error.id });
    case "RecurringCostsChanged":
      return failure(409, { type: "RecurringCostsChanged" });
    case "NotLatest":
    case "NextCycleNotEmpty":
    case "CompleteConflict":
    case "UndoConflict":
      return failure(409, { type: error.type });
    case "SettlementNotReady": {
      const errors = error.errors.map((reason) =>
        reason.type === "LowVariableNotAcknowledged"
          ? { ...reason, warnings: [...reason.warnings] }
          : reason,
      );
      const conflict = errors.some((reason) =>
        [
          "CycleMismatch",
          "SamePayPeriodNotAcknowledged",
          "LowVariableNotAcknowledged",
          "DebitBalanceStale",
          "ExternalTotalChanged",
        ].includes(reason.type),
      );
      return failure(conflict ? 409 : 422, { type: error.type, errors });
    }
    case "DraftNotFound":
      return failure(404, { type: "NotFound", resource: "settlement_draft" });
    case "DraftLineInvalid":
      return invalidRequest({ issues: [{ path: ["lines"], message: error.message }] });
    case "ExternalTotalChanged":
      return failure(409, { type: error.type, latest: error.latest });
    case "CalendarOutOfRange":
      return internalError;
  }
};
