import type { PlainMonth } from "../calendar/month";
import type { RecurringCostId } from "../ids";
import { type BoundedYen, type NonNegativeYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  annualReserveInstallment,
  type CostGroup,
  type RecurringCost,
  type RecurringCostKind,
} from "./recurring-cost";

/** 精算の行が、どの定期支出から来たか（schema §5.2 の写しの列） */
export type RecurringCostRef = {
  readonly id: RecurringCostId;
  readonly kind: RecurringCostKind;
  readonly costGroup: CostGroup;
};

/** 確定した行。臨時固定費（adhoc）も、ここに入る */
export type ConfirmedCostLine = {
  readonly state: "confirmed";
  readonly source: RecurringCostRef | "adhoc" | "pre_start";
  readonly name: NonEmptyText;
  readonly amount: BoundedYen;
  readonly edited: boolean;
};

/** 未確定の行。未確定にできるのは毎月変動（variable）だけ（schema §5.2） */
export type UnconfirmedCostLine = {
  readonly state: "unconfirmed";
  readonly source: (RecurringCostRef & { readonly kind: "variable" }) | "pre_start";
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
      return confirmed(cost, cost.amount);
    case "annual_reserve":
      return confirmed(cost, annualReserveInstallment(cost.annualAmount));
    case "variable":
      return {
        state: "unconfirmed",
        source: { id: cost.id, kind: cost.kind, costGroup: cost.costGroup },
        name: cost.name,
      };
    case "occasional":
      return confirmed(cost, Yen.zero);
  }
};

const confirmed = (cost: RecurringCost, amount: BoundedYen): ConfirmedCostLine => ({
  state: "confirmed",
  source: { id: cost.id, kind: cost.kind, costGroup: cost.costGroup },
  name: cost.name,
  amount,
  edited: false,
});

const preStartName = NonEmptyText.preStartCostLineName;

export const preStartLine = (amount: BoundedYen | null): CostLine =>
  amount === null
    ? { state: "unconfirmed", source: "pre_start", name: preStartName }
    : { state: "confirmed", source: "pre_start", name: preStartName, amount, edited: true };

/** 初回だけ、回答を必須とする導入前の利用分を末尾に置く。 */
export const initialCostLines = (
  costs: readonly RecurringCost[],
  isFirstSettlement: boolean,
): readonly CostLine[] => [
  ...costs.map(initialCostLine),
  ...(isFirstSettlement ? [preStartLine(null)] : []),
];

/** 手入力・臨時行を保存し、未編集行だけを使用中のマスタから作り直す（schema §5.2）。 */
export const refreshCostLines = (
  lines: readonly CostLine[],
  costs: readonly RecurringCost[],
): readonly CostLine[] => {
  const master = new Map(costs.map((cost) => [cost.id, cost]));
  const seen = new Set<RecurringCostId>();
  const refreshed = lines.flatMap((line): readonly CostLine[] => {
    if (typeof line.source === "string") {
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

/** 行の出どころの発生パターン。臨時固定費と導入前の利用分はそれぞれの種別。 */
export const sourceKind = (
  source: ConfirmedCostLine["source"],
): RecurringCostKind | "adhoc" | "pre_start" => (typeof source === "string" ? source : source.kind);

const isVariableRef = (
  source: RecurringCostRef | "adhoc" | "pre_start",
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

/** 給料月が更新月と一致する年払いの項目（要件 §5.3-2・§4 用語） */
export const renewalReminders = (
  costs: readonly RecurringCost[],
  payMonth: PlainMonth,
): readonly RecurringCostId[] => costs.filter((c) => renewsIn(c, payMonth)).map((c) => c.id);

/** 年払いかどうかは kind で判定する（余分な renewalMonth を持つ値が来ても、年払い以外は返さない） */
const renewsIn = (cost: RecurringCost, payMonth: PlainMonth): boolean =>
  cost.kind === "annual_reserve" && cost.renewalMonth === payMonth.month;
