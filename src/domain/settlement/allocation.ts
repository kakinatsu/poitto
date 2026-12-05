import { type NonNegativeYen, type PositiveYen, Yen } from "../money/yen";
import type { SweepRule } from "./sweep-rule";

/** 総スイープ額の符号で、2 つの場合に分ける（要件 §5.3-5、domain-design §3.5） */
export type Allocation =
  | {
      readonly kind: "surplus";
      readonly extraRepayment: NonNegativeYen;
      readonly savings: NonNegativeYen;
    }
  | { readonly kind: "deficit"; readonly shortfall: PositiveYen };

/**
 * 総スイープ額を、追加返済と貯金に配分する（要件 §6 総スイープ額の配分・端数処理ルール）。
 * 赤字（総スイープ額 < 0）なら、追加返済・貯金は無く、不足額だけを返す。
 */
export const allocate = (total: Yen, rule: SweepRule): Allocation => {
  const sign = Yen.classify(total);
  switch (sign.kind) {
    case "negative":
      return { kind: "deficit", shortfall: sign.magnitude };
    case "zero":
      return surplus(Yen.zero, rule);
    case "positive":
      return surplus(sign.value, rule);
  }
};

const surplus = (total: NonNegativeYen, rule: SweepRule): Allocation => {
  const { part, rest } = Yen.splitAt(total, extraRepaymentBeforeCap(total, rule));
  return { kind: "surplus", extraRepayment: part, savings: rest };
};

const extraRepaymentBeforeCap = (total: NonNegativeYen, rule: SweepRule): NonNegativeYen => {
  switch (rule.kind) {
    case "savings_only":
      return Yen.zero;
    case "fixed":
      // min(総スイープ額, 固定額) は Yen.splitAt が切り詰める
      return rule.amount;
    case "ratio":
      return Yen.floorMulBp(total, rule.ratio);
  }
};
