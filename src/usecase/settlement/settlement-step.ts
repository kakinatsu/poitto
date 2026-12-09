import { Result } from "better-result";
import type { RecurringCostId } from "../../domain/ids";
import { type BoundedYen, Yen } from "../../domain/money/yen";
import type { NonEmptyText } from "../../domain/non-empty-text";
import {
  type CostLine,
  initialCostLine,
  preStartLine,
} from "../../domain/recurring-cost/cost-line";
import type { DraftContext, DraftStepWrite, StoredDraft } from "../ports";

type Step1 = Extract<DraftStepWrite, { step: 1 }>;
type Step3 = Extract<DraftStepWrite, { step: 3 }>;
type Step4 = Extract<DraftStepWrite, { step: 4 }>;

export type CostLineInput =
  | {
      readonly kind: "recurring_cost";
      readonly id: RecurringCostId;
      readonly amount: BoundedYen | null;
    }
  | { readonly kind: "adhoc"; readonly name: NonEmptyText; readonly amount: BoundedYen }
  | { readonly kind: "pre_start"; readonly amount: BoundedYen | null };

export type DraftStepInput =
  | Step1
  | Step3
  | Step4
  | { readonly step: 2; readonly inputs: readonly CostLineInput[] };

export type DraftStepError =
  | { readonly type: "ExternalTotalChanged"; readonly latest: BoundedYen }
  | { readonly type: "DraftLineInvalid"; readonly message: string }
  | { readonly type: "RecurringCostNotFound" }
  | { readonly type: "AboveTotalLimit"; readonly scope: "step2" };

const invalidLine = (message: string) => Result.err({ type: "DraftLineInvalid", message } as const);

const prepareLines = (
  context: DraftContext,
  draft: StoredDraft,
  inputs: readonly CostLineInput[],
): Result<readonly CostLine[], DraftStepError> => {
  const costs = new Map(context.activeCosts.map((cost) => [cost.id, cost]));
  const recurring = inputs.flatMap((input) => (input.kind === "recurring_cost" ? [input.id] : []));
  const submitted = new Set(recurring);
  if (submitted.size !== recurring.length) {
    return invalidLine("同じ定期支出を 2 回指定できません");
  }
  if (
    inputs.filter((input) => input.kind === "pre_start").length !==
    (context.previous === null ? 1 : 0)
  ) {
    return invalidLine("使い始める前の利用分は初回精算だけ 1 行必要です");
  }
  if (context.activeCosts.some((cost) => !submitted.has(cost.id))) {
    return invalidLine("使用中の定期支出が不足しています。下書きを読み直してください");
  }

  const lineFromInput = (input: CostLineInput): Result<CostLine, DraftStepError> => {
    switch (input.kind) {
      case "adhoc":
        return Result.ok({
          state: "confirmed",
          source: "adhoc",
          name: input.name,
          amount: input.amount,
          edited: true,
        });
      case "pre_start":
        return Result.ok(preStartLine(input.amount));
      case "recurring_cost": {
        const saved = draft.costLines.find(
          (line) =>
            line.state === "confirmed" &&
            line.edited &&
            typeof line.source !== "string" &&
            line.source.id === input.id,
        );
        const cost = costs.get(input.id);
        if (input.amount !== null && saved !== undefined) {
          return Result.ok({
            state: "confirmed",
            source: saved.source,
            name: saved.name,
            amount: input.amount,
            edited: true,
          });
        }
        if (cost === undefined) {
          return Result.err({ type: "RecurringCostNotFound" });
        }
        if (input.amount === null) {
          return Result.ok(initialCostLine(cost));
        }
        return Result.ok({
          state: "confirmed",
          source: { id: cost.id, kind: cost.kind, costGroup: cost.costGroup },
          name: cost.name,
          amount: input.amount,
          edited: true,
        });
      }
    }
  };
  return Result.all(inputs.map(lineFromInput)).andThen((lines) =>
    Yen.sumBounded(lines.flatMap((line) => (line.state === "confirmed" ? [line.amount] : [])))
      .map(() => lines)
      .mapError(() => ({ type: "AboveTotalLimit", scope: "step2" }) as const),
  );
};

export const prepareStep = (
  context: DraftContext,
  draft: StoredDraft,
  input: DraftStepInput,
): Result<DraftStepWrite, DraftStepError> => {
  switch (input.step) {
    case 1:
    case 3:
      return Result.ok(input);
    case 2:
      return prepareLines(context, draft, input.inputs).map((lines) => ({ step: 2, lines }));
    case 4:
      return input.recordedTotal === context.totals.externalRecordedTotal
        ? Result.ok(input)
        : Result.err({
            type: "ExternalTotalChanged",
            latest: context.totals.externalRecordedTotal,
          });
  }
};
