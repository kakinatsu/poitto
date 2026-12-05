import type { RatioBp } from "../money/ratio-bp";
import type { PositiveYen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/**
 * 総スイープ額の配分ルール（要件 §5.4・§6、domain-design §3.4）。
 * schema §3.1 の表全体の CHECK（sweep_rule に応じた列の組み合わせ）と、同じ制約を型で表す。
 */
export type SweepRule =
  | { readonly kind: "savings_only" }
  | { readonly kind: "fixed"; readonly label: NonEmptyText; readonly amount: PositiveYen }
  | { readonly kind: "ratio"; readonly label: NonEmptyText; readonly ratio: RatioBp };
