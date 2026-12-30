// ユースケース・ドメインの失敗を、HTTP の状態コードと ErrorResponse に写す（domain-design §8）。
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ApiError, ErrorResponse } from "../contract/error";
import type { BudgetBoxUpdateError } from "../domain/budget/budget-box";
import { PlainDate } from "../domain/calendar/plain-date";
import type { CardUpdateError } from "../domain/card/card";
import type { CategoryUpdateError } from "../domain/category/category";
import type { RecordExpenseError } from "../domain/expense/expense";
import type { OccurredOnError } from "../domain/expense/occurred-on";
import type { ShortcutError } from "../domain/expense/shortcut-expense";
import type { SpentAmountError } from "../domain/expense/spent-amount";
import type {
  MonthlyPlanError,
  PlanBudgetBoxError,
  PreviousActualError,
} from "../domain/plan/monthly-plan";
import type { RecurringCostUpdateError } from "../domain/recurring-cost/recurring-cost";
import type { CompletionError } from "../domain/settlement/ready-settlement";
import type { CalendarOutOfRange } from "../usecase/dashboard/get-dashboard";
import type { CategoryNotFound } from "../usecase/expense/record-expense";
import type {
  BudgetBoxesChanged,
  CardsChanged,
  CategoriesChanged,
  RecurringCostsChanged,
  ShortcutDefaultCategoryArchived,
} from "../usecase/ports";
import type {
  CompleteSettlementError,
  UndoSettlementError,
} from "../usecase/settlement/settlement-completion";
import type { DraftNotFound, OutflowOutOfRange } from "../usecase/settlement/settlement-draft";
import type { StepError } from "../usecase/settlement/settlement-step";
import type { NotSetUp } from "../usecase/setup/require-setup";

export type Failure = { readonly status: ContentfulStatusCode; readonly body: ErrorResponse };

export type UsecaseError =
  | NotSetUp
  | { readonly type: "AlreadySetUp" }
  | CalendarOutOfRange
  | OutflowOutOfRange
  | OccurredOnError
  | CategoryNotFound
  | RecordExpenseError
  | SpentAmountError
  | ShortcutError
  | BudgetBoxUpdateError
  | BudgetBoxesChanged
  | MonthlyPlanError
  | PlanBudgetBoxError
  | PreviousActualError
  | CategoryUpdateError
  | CategoriesChanged
  | ShortcutDefaultCategoryArchived
  | RecurringCostUpdateError
  | RecurringCostsChanged
  | CardUpdateError
  | CardsChanged
  | DraftNotFound
  | StepError
  | CompleteSettlementError
  | UndoSettlementError
  | { readonly type: "RecordNotFound"; readonly resource: "expense" | "settlement" | "transfer" }
  | { readonly type: "CycleNotFound" };

export const internalError: Failure = {
  status: 500,
  body: { error: { type: "InternalError" } },
};

export const malformedBody: Failure = {
  status: 400,
  body: {
    error: {
      type: "InvalidRequest",
      issues: [{ path: [], message: "本文が JSON として読めません" }],
    },
  },
};

type ValidationError = {
  readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[];
};

/**
 * Standard Schema の検証の失敗の 1 件（@standard-schema/spec の Issue のうち、使う形だけを書く）。
 * path の要素は、キーそのものか、キーを包んだ { key } のどちらか
 */
export type StandardIssue = {
  readonly message: string;
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
};

/** hono-openapi の validator の失敗を、Zod の失敗と同じ InvalidRequest の本文にする */
export const invalidRequestFromIssues = (issues: readonly StandardIssue[]): Failure =>
  invalidRequest({
    issues: issues.map((issue) => ({
      path: (issue.path ?? []).map((segment) =>
        typeof segment === "object" ? segment.key : segment,
      ),
      message: issue.message,
    })),
  });

export const invalidRequest = (error: ValidationError): Failure => ({
  status: 400,
  body: {
    error: {
      type: "InvalidRequest",
      issues: error.issues.map((i) => ({
        path: i.path.map((p) => (typeof p === "symbol" ? String(p) : p)),
        message: i.message,
      })),
    },
  },
});

const needsStateFix = (reason: CompletionError): boolean => {
  switch (reason.type) {
    case "CycleMismatch":
    case "BalancesStale":
    case "BalancesCardsChanged":
    case "LowVariableNotAcknowledged":
    case "SamePayPeriodNotAcknowledged":
    case "UnrecordedNotAcknowledged":
      return true;
    case "SalaryMissing":
    case "CostLineUnconfirmed":
    case "CostTotalOutOfRange":
    case "VariableBudgetOutOfRange":
    case "BalancesMissing":
      return false;
  }
};

const failure = (status: ContentfulStatusCode, error: ApiError): Failure => ({
  status,
  body: { error },
});

export const toFailure = (err: UsecaseError): Failure => {
  switch (err.type) {
    case "NotSetUp":
    case "AlreadySetUp":
    case "BudgetBoxesChanged":
    case "CategoriesChanged":
    case "RecurringCostsChanged":
    case "CardsChanged":
    case "CardSetChanged":
    case "NotLatest":
    case "NextCycleNotEmpty":
    case "CompleteConflict":
    case "UndoConflict":
      return failure(409, { type: err.type });
    case "DefaultCategoryNotSet":
    case "CategoryArchived":
    case "NothingSpent":
    case "ShortcutDefaultCategoryArchived":
      return failure(422, { type: err.type });
    case "CategoryNotFound":
      return failure(404, { type: "NotFound", resource: "category" });
    case "BudgetBoxNotFound":
      return failure(404, { type: "NotFound", resource: "budget_box" });
    case "RecurringCostNotFound":
      return failure(404, { type: "NotFound", resource: "recurring_cost" });
    case "CardNotFound":
      return failure(404, { type: "NotFound", resource: "card" });
    case "DraftNotFound":
      return failure(404, { type: "NotFound", resource: "settlement_draft" });
    case "RecordNotFound":
      return failure(404, { type: "NotFound", resource: err.resource });
    case "CycleNotFound":
      return failure(404, { type: "NotFound", resource: "cycle" });
    case "OccurredOnOutOfRange":
      return failure(422, {
        type: "OccurredOnOutOfRange",
        earliest: PlainDate.toIsoString(err.earliest),
        latest: PlainDate.toIsoString(err.latest),
      });
    case "CategoryNameDuplicated":
      return failure(422, { type: "CategoryNameDuplicated", name: err.name });
    case "CardNameDuplicated":
      return failure(422, { type: "CardNameDuplicated", name: err.name });
    case "AboveTotalLimit":
      return failure(422, { type: "AboveTotalLimit", scope: err.scope });
    case "ActiveCategoryMissing":
      return failure(409, { type: "ActiveCategoryMissing", categoryId: err.id });
    case "ActiveRecurringCostMissing":
      return failure(409, { type: "ActiveRecurringCostMissing", recurringCostId: err.id });
    case "ActiveCardMissing":
      return failure(409, { type: "ActiveCardMissing", cardId: err.id });
    case "CategoryIdDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["categories"], message: "カテゴリ ID が重複しています" }],
      });
    case "RecurringCostIdDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["recurringCosts"], message: "定期支出 ID が重複しています" }],
      });
    case "CardIdDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["cards"], message: "カード ID が重複しています" }],
      });
    case "UnknownBudgetBoxId":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["budgetBoxes"], message: `予算の枠（${err.id}）が見つかりません` }],
      });
    case "BudgetBoxIdDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["budgetBoxes"], message: "予算の枠 ID が重複しています" }],
      });
    case "BudgetBoxMissing":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["budgetBoxes"], message: "予算の枠が不足しています" }],
      });
    case "BudgetBoxNameDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["budgetBoxes"], message: "予算の枠の名前が重複しています" }],
      });
    case "CostLineRecurringCostDuplicated":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["lines"], message: "定期支出 ID が重複しています" }],
      });
    case "ActiveRecurringCostLineMissing":
      return failure(400, {
        type: "InvalidRequest",
        issues: [{ path: ["lines"], message: "使っている定期支出が不足しています" }],
      });
    case "SettlementNotReady":
      return failure(err.errors.some(needsStateFix) ? 409 : 422, {
        type: "SettlementNotReady",
        errors: err.errors.map((reason) =>
          reason.type === "LowVariableNotAcknowledged"
            ? { ...reason, warnings: [...reason.warnings] }
            : reason,
        ),
      });
    case "CalendarOutOfRange":
    case "OutflowOutOfRange":
    case "BalanceTotalOutOfRange":
    case "PreviousActualOutOfRange":
      return failure(500, { type: "InternalError" });
  }
};
