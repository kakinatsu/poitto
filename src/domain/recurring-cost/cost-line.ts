import type { PlainMonth } from "../calendar/month";
import type { DayOfMonth } from "../calendar/payday";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type NonNegativeYen, type PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import {
  type CostGroup,
  type RecurringCost,
  type RecurringCostKind,
  reserveInstallment,
} from "./recurring-cost";
import { isChargeMonth, type ReserveSchedule } from "./reserve-schedule";

/** 精算の行が写す定期支出の値（domain-design §3.3、schema §5.2）。引き落としの判定に使う値も写す */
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
      readonly chargeAmount: PositiveBoundedYen;
      readonly schedule: ReserveSchedule;
    };

/** 確定した行。臨時固定費（adhoc）も、ここに入る */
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

/** 前回の精算での、定期支出ごとの実績額。初回の精算では空 */
export type PreviousActuals = ReadonlyMap<RecurringCostId, NonNegativeYen>;

export type LowVariableWarning = {
  readonly recurringCostId: RecurringCostId;
  readonly name: NonEmptyText;
  readonly amount: NonNegativeYen;
  readonly previous: NonNegativeYen;
};

export const costRef = (cost: RecurringCost): RecurringCostRef => {
  switch (cost.kind) {
    case "fixed":
    case "variable":
    case "occasional":
      return { id: cost.id, kind: cost.kind, costGroup: cost.costGroup, chargeDay: cost.chargeDay };
    case "annual_reserve":
      return {
        id: cost.id,
        kind: cost.kind,
        costGroup: cost.costGroup,
        chargeDay: cost.chargeDay,
        chargeAmount: cost.chargeAmount,
        schedule: cost.schedule,
      };
  }
};

/**
 * 下書きを作るときの各行の初期状態（要件 §5.3-2、schema §5.2）。
 * - 毎月定額：既定額で確定
 * - まとめ払い積立：ceil(1 回の額 ÷ N) で確定
 * - 毎月変動：未確定
 * - 不定期：0 円で確定（今月なし）
 */
export const initialCostLine = (cost: RecurringCost): CostLine => {
  switch (cost.kind) {
    case "fixed":
      return confirmed(cost, cost.amount);
    case "annual_reserve":
      return confirmed(cost, reserveInstallment(cost.chargeAmount, cost.schedule.intervalMonths));
    case "variable":
      return {
        state: "unconfirmed",
        source: {
          id: cost.id,
          kind: cost.kind,
          costGroup: cost.costGroup,
          chargeDay: cost.chargeDay,
        },
        name: cost.name,
      };
    case "occasional":
      return confirmed(cost, Yen.zero);
  }
};

const confirmed = (cost: RecurringCost, amount: BoundedYen): ConfirmedCostLine => ({
  state: "confirmed",
  source: costRef(cost),
  name: cost.name,
  amount,
  edited: false,
});

export const initialCostLines = (costs: readonly RecurringCost[]): readonly CostLine[] =>
  costs.map(initialCostLine);

/** 手入力・臨時行を保存し、未編集行だけを使用中のマスタから作り直す（schema §5.2）。 */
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

/** 行の出どころの発生パターン。臨時固定費は adhoc。 */
export const sourceKind = (source: ConfirmedCostLine["source"]): RecurringCostKind | "adhoc" =>
  source === "adhoc" ? "adhoc" : source.kind;

const isVariableRef = (
  source: RecurringCostRef | "adhoc",
): source is RecurringCostRef & { readonly kind: "variable" } => sourceKind(source) === "variable";

/**
 * 毎月変動の項目で、確認ダイアログを出すもの（要件 §5.3-2）。
 * 前回実績があり、0 円または前回実績の 50% 未満が入力されたとき。前回実績が無ければ出さない。
 * 「50% 未満」は amount × 2 < previous と整数で比べる（domain-design §3.3）。
 */
export const lowVariableWarnings = (
  lines: readonly CostLine[],
  previous: PreviousActuals,
): readonly LowVariableWarning[] =>
  lines.flatMap((line): readonly LowVariableWarning[] => {
    // 未確定の行は、金額の有無ではなく状態で除く（余分な amount を持つ値が来ても警告しない）
    if (line.state === "unconfirmed" || !isVariableRef(line.source)) {
      return [];
    }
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
  });

/** 前回 0 円だった不定期の項目。「今月請求の可能性あり」と出す（要件 §5.3-2）。初回の精算では出さない */
export const occasionalHints = (
  costs: readonly RecurringCost[],
  previous: PreviousActuals,
): readonly RecurringCostId[] =>
  costs.filter((c) => c.kind === "occasional" && previous.get(c.id) === 0).map((c) => c.id);

/** 給料月が引き落とし月と一致するまとめ払い積立の項目（要件 §5.3-2・§4 用語） */
export const renewalReminders = (
  costs: readonly RecurringCost[],
  payMonth: PlainMonth,
): readonly RecurringCostId[] => costs.filter((c) => renewsIn(c, payMonth)).map((c) => c.id);

/** まとめ払い積立かどうかは kind で判定する（余分な値を持つ項目は返さない） */
const renewsIn = (cost: RecurringCost, payMonth: PlainMonth): boolean =>
  cost.kind === "annual_reserve" && isChargeMonth(cost.schedule, payMonth);
