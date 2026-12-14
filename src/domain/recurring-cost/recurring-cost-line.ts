import type { Month, PlainMonth } from "../calendar/month";
import type { DayOfMonth } from "../calendar/payday";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { LowVariableWarning, PreviousActuals } from "./cost-line";
import { annualReserveInstallment, type CostGroup } from "./recurring-cost";

/** マスタの定期支出。どの発生パターンも引き落とし日を持つ（domain-design §3.3、schema §3.4） */
export type RecurringCost =
  | {
      readonly kind: "fixed";
      readonly id: RecurringCostId;
      readonly name: NonEmptyText;
      readonly costGroup: CostGroup;
      readonly chargeDay: DayOfMonth;
      readonly amount: BoundedYen;
    }
  | {
      readonly kind: "annual_reserve";
      readonly id: RecurringCostId;
      readonly name: NonEmptyText;
      readonly costGroup: CostGroup;
      readonly chargeDay: DayOfMonth;
      readonly annualAmount: PositiveBoundedYen;
      readonly renewalMonth: Month;
    }
  | {
      readonly kind: "variable";
      readonly id: RecurringCostId;
      readonly name: NonEmptyText;
      readonly costGroup: CostGroup;
      readonly chargeDay: DayOfMonth;
      readonly referenceAmount: BoundedYen | null;
    }
  | {
      readonly kind: "occasional";
      readonly id: RecurringCostId;
      readonly name: NonEmptyText;
      readonly costGroup: CostGroup;
      readonly chargeDay: DayOfMonth;
      readonly referenceAmount: BoundedYen | null;
    };

/** 精算の行が写す定期支出の値（schema §5.2）。引き落としの判定に使う値も写す */
export type RecurringCostRef =
  | {
      readonly id: RecurringCostId;
      readonly kind: "fixed" | "variable" | "occasional";
      readonly costGroup: CostGroup;
      readonly chargeDay: DayOfMonth;
    }
  | {
      readonly id: RecurringCostId;
      readonly kind: "annual_reserve";
      readonly costGroup: CostGroup;
      readonly chargeDay: DayOfMonth;
      readonly renewalMonth: Month;
      readonly annualAmount: PositiveBoundedYen;
    };

/** 確定した行。臨時固定費（adhoc）もここに入る */
export type ConfirmedCostLine = {
  readonly state: "confirmed";
  readonly source: RecurringCostRef | "adhoc";
  readonly name: NonEmptyText;
  readonly amount: BoundedYen;
  readonly edited: boolean;
};

/** 未確定の行。未確定にできるのは毎月変動（variable）だけ（schema §5.2） */
export type UnconfirmedCostLine = {
  readonly state: "unconfirmed";
  readonly source: RecurringCostRef & { readonly kind: "variable" };
  readonly name: NonEmptyText;
};

/** 精算の下書きの、定期支出・臨時固定費の行（domain-design §3.3） */
export type CostLine = ConfirmedCostLine | UnconfirmedCostLine;

const confirmed = (
  source: RecurringCostRef,
  name: NonEmptyText,
  amount: BoundedYen,
): ConfirmedCostLine => ({
  state: "confirmed",
  source,
  name,
  amount,
  edited: false,
});

/**
 * 下書きを作るときの各行の初期状態（要件 §5.3-2、schema §5.2）。
 * - 毎月定額：既定額で確定
 * - 年払い積立：ceil(年額 ÷ 12) で確定
 * - 毎月変動：未確定
 * - 不定期：0 円で確定（今月なし）
 */
export const initialCostLine = (cost: RecurringCost): CostLine => {
  switch (cost.kind) {
    case "fixed":
      return confirmed(
        { id: cost.id, kind: "fixed", costGroup: cost.costGroup, chargeDay: cost.chargeDay },
        cost.name,
        cost.amount,
      );
    case "annual_reserve":
      return confirmed(
        {
          id: cost.id,
          kind: "annual_reserve",
          costGroup: cost.costGroup,
          chargeDay: cost.chargeDay,
          renewalMonth: cost.renewalMonth,
          annualAmount: cost.annualAmount,
        },
        cost.name,
        annualReserveInstallment(cost.annualAmount),
      );
    case "variable":
      return {
        state: "unconfirmed",
        source: {
          id: cost.id,
          kind: "variable",
          costGroup: cost.costGroup,
          chargeDay: cost.chargeDay,
        },
        name: cost.name,
      };
    case "occasional":
      return confirmed(
        { id: cost.id, kind: "occasional", costGroup: cost.costGroup, chargeDay: cost.chargeDay },
        cost.name,
        Yen.zero,
      );
  }
};

export const initialCostLines = (costs: readonly RecurringCost[]): readonly CostLine[] =>
  costs.map(initialCostLine);

/** 手入力・臨時行を保存し、未編集行だけを使用中のマスタから作り直す（schema §5.2、要件 §5.3） */
export const refreshCostLines = (
  lines: readonly CostLine[],
  costs: readonly RecurringCost[],
): readonly CostLine[] => {
  const master = new Map(costs.map((cost) => [cost.id, cost]));
  const seen = new Set<RecurringCostId>();
  const refreshed = lines.flatMap((line): readonly CostLine[] => {
    if (line.source === "adhoc") {
      return [line];
    }
    seen.add(line.source.id);
    if (line.state === "confirmed" && line.edited) {
      return [line];
    }
    const latest = master.get(line.source.id);
    return latest === undefined ? [] : [initialCostLine(latest)];
  });
  return [...refreshed, ...costs.filter((cost) => !seen.has(cost.id)).map(initialCostLine)];
};

const lowVariableWarningForLine = (
  line: CostLine,
  previous: PreviousActuals,
): readonly LowVariableWarning[] => {
  if (line.state === "unconfirmed" || line.source === "adhoc") {
    return [];
  }
  switch (line.source.kind) {
    case "fixed":
    case "occasional":
    case "annual_reserve":
      return [];
    case "variable": {
      const before = previous.get(line.source.id);
      if (before === undefined) {
        return [];
      }
      const low = line.amount === 0 || line.amount * 2 < before;
      return low
        ? [
            {
              recurringCostId: line.source.id,
              name: line.name,
              amount: line.amount,
              previous: before,
            },
          ]
        : [];
    }
  }
};

/**
 * 毎月変動の項目で、確認ダイアログを出すもの（要件 §5.3-2、domain-design §3.3）。
 * 前回実績があり、0 円または前回実績の 50% 未満（amount × 2 < previous）が入力されたとき。
 */
export const lowVariableWarnings = (
  lines: readonly CostLine[],
  previous: PreviousActuals,
): readonly LowVariableWarning[] =>
  lines.flatMap((line) => lowVariableWarningForLine(line, previous));

/** 前回 0 円だった不定期の項目。「今月請求の可能性あり」と出す（要件 §5.3-2） */
export const occasionalHints = (
  costs: readonly RecurringCost[],
  previous: PreviousActuals,
): readonly RecurringCostId[] =>
  costs.filter((c) => c.kind === "occasional" && previous.get(c.id) === 0).map((c) => c.id);

/** 給料月が更新月と一致する年払いの項目（要件 §5.3-2・§4 用語） */
export const renewalReminders = (
  costs: readonly RecurringCost[],
  payMonth: PlainMonth,
): readonly RecurringCostId[] => costs.filter((c) => renewsIn(c, payMonth)).map((c) => c.id);

const renewsIn = (cost: RecurringCost, payMonth: PlainMonth): boolean =>
  cost.kind === "annual_reserve" && cost.renewalMonth === payMonth.month;
