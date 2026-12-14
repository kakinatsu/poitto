import { Result } from "better-result";
import type { Instant } from "../calendar/instant";
import type { Month } from "../calendar/month";
import type { DayOfMonth } from "../calendar/payday";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** 定期支出の区分（schema §3.4） */
export type CostGroup = "living" | "subscription" | "debt_minimum" | "other";

/** 発生パターン（要件 §4 用語、coding-guide §4.7） */
export type RecurringCostKind = "fixed" | "annual_reserve" | "variable" | "occasional";

type Common = {
  readonly name: NonEmptyText;
  readonly costGroup: CostGroup;
  /** 引き落とし日（月の日。1〜31。要件 §4 用語、schema §3.4） */
  readonly chargeDay: DayOfMonth;
};

/** マスタの定期支出。発生パターンごとに持つ値が違う（domain-design §3.3） */
export type RecurringCostDetails =
  | (Common & { readonly kind: "fixed"; readonly amount: BoundedYen })
  | (Common & {
      readonly kind: "annual_reserve";
      readonly annualAmount: PositiveBoundedYen;
      readonly renewalMonth: Month;
    })
  | (Common & {
      readonly kind: "variable" | "occasional";
      readonly referenceAmount: BoundedYen | null;
    });

export type RecurringCost = RecurringCostDetails & { readonly id: RecurringCostId };
export type RecurringCostEntry = RecurringCost & { readonly archivedAt: Instant | null };

/** 年払いの月割り積立額 ceil(年額 ÷ 12)（要件 §6 端数処理ルール） */
export const annualReserveInstallment = (annual: PositiveBoundedYen): PositiveBoundedYen =>
  Yen.ceilDivBy12(annual);

export type RecurringCostInput = {
  readonly id: RecurringCostId | null;
  readonly details: RecurringCostDetails;
  readonly archived: boolean;
};

type OrderedCost = {
  readonly details: RecurringCostDetails;
  readonly archivedAt: Instant | null;
  readonly sortOrder: number;
};

export type RecurringCostWrite = OrderedCost &
  (
    | { readonly operation: "insert" }
    | { readonly operation: "update"; readonly id: RecurringCostId }
  );

export type RecurringCostUpdateError =
  | { readonly type: "RecurringCostNotFound"; readonly id: RecurringCostId }
  | { readonly type: "RecurringCostIdDuplicated"; readonly id: RecurringCostId }
  | { readonly type: "ActiveRecurringCostMissing"; readonly id: RecurringCostId }
  | { readonly type: "AboveTotalLimit"; readonly scope: "master" };

/** 下書きで確定額となる部分だけを合計する（要件 §6）。目安額とアーカイブ済みは含めない。 */
const confirmedAmount = (input: RecurringCostInput): BoundedYen => {
  if (input.archived) {
    return Yen.zero;
  }
  switch (input.details.kind) {
    case "fixed":
      return input.details.amount;
    case "annual_reserve":
      return annualReserveInstallment(input.details.annualAmount);
    case "variable":
    case "occasional":
      return Yen.zero;
  }
};

/** 送らなかったアーカイブ済みは変えず、使っている項目の省略は拒む（domain-design §7.1）。 */
export const planRecurringCostUpdate = (
  current: readonly RecurringCostEntry[],
  inputs: readonly RecurringCostInput[],
  now: Instant,
): Result<readonly RecurringCostWrite[], RecurringCostUpdateError> => {
  const archivedAtById = new Map<RecurringCostId | null, Instant | null>(
    current.map((cost) => [cost.id, cost.archivedAt]),
  );
  const sent = new Set<RecurringCostId>();
  for (const { id } of inputs) {
    if (id === null) {
      continue;
    }
    if (!archivedAtById.has(id)) {
      return Result.err({ type: "RecurringCostNotFound", id });
    }
    if (sent.has(id)) {
      return Result.err({ type: "RecurringCostIdDuplicated", id });
    }
    sent.add(id);
  }
  for (const { id, archivedAt } of current) {
    if (archivedAt === null && !sent.has(id)) {
      return Result.err({ type: "ActiveRecurringCostMissing", id });
    }
  }
  if (Yen.sumBounded(inputs.map(confirmedAmount)).isErr()) {
    return Result.err({ type: "AboveTotalLimit", scope: "master" });
  }
  return Result.ok(
    inputs.map(({ id, details, archived }, sortOrder): RecurringCostWrite => {
      const before = archivedAtById.get(id);
      const fields = { details, archivedAt: archived ? (before ?? now) : null, sortOrder };
      return id === null
        ? { operation: "insert", ...fields }
        : { operation: "update", id, ...fields };
    }),
  );
};
