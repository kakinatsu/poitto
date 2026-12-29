import { type NonNegativeYen, type PositiveYen, Yen, type YenSign } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { SweepRule } from "./sweep-rule";

/**
 * 振替チェックリストの 1 行（要件 §5.3-5、domain-design §3.5）。
 * 金額は PositiveYen なので、0 円の振替は作れない（domain-design §1.3）。
 * kind は schema §5.3 の settlement_transfers.kind と同じ値にする。
 */
export type Transfer =
  | { readonly kind: "debit_refill"; readonly amount: PositiveYen } // メイン → デビット
  | { readonly kind: "debit_return"; readonly amount: PositiveYen } // デビット → メイン（余剰回収）
  | { readonly kind: "extra_repayment"; readonly label: NonEmptyText; readonly amount: PositiveYen }
  | { readonly kind: "savings"; readonly amount: PositiveYen }
  | { readonly kind: "savings_withdrawal"; readonly amount: PositiveYen }; // 貯金 → メイン（補填）

/**
 * 振替チェックリストを作る（要件 §5.3-5）。
 * 順序は、デビットの補充（または回収）、追加返済、貯金（赤字なら補填）とする。
 */
export const buildTransfers = (
  result: {
    readonly debitRefill: Yen;
    readonly extraRepayment: NonNegativeYen;
    readonly savingsNet: Yen;
  },
  rule: SweepRule,
): readonly Transfer[] => [
  ...debitTransfers(result.debitRefill),
  ...extraRepaymentTransfer(Yen.classify(result.extraRepayment), rule),
  ...savingsTransfers(result.savingsNet),
];

const debitTransfers = (debitRefill: Yen): readonly Transfer[] => {
  const sign = Yen.classify(debitRefill);
  switch (sign.kind) {
    case "positive":
      return [{ kind: "debit_refill", amount: sign.value }];
    case "zero":
      return [];
    case "negative":
      return [{ kind: "debit_return", amount: sign.magnitude }];
  }
};

const extraRepaymentTransfer = (sign: YenSign, rule: SweepRule): readonly Transfer[] => {
  switch (rule.kind) {
    case "savings_only":
      return [];
    case "fixed":
    case "ratio":
      return sign.kind === "positive"
        ? [{ kind: "extra_repayment", label: rule.label, amount: sign.value }]
        : [];
  }
};

/** 貯金口座との差し引き（配分の貯金額 − 貯金から出した額、赤字時は −不足額 − 貯金から出した額）を 1 行に相殺する */
const savingsTransfers = (savingsNet: Yen): readonly Transfer[] => {
  const sign = Yen.classify(savingsNet);
  switch (sign.kind) {
    case "positive":
      return [{ kind: "savings", amount: sign.value }];
    case "zero":
      return [];
    case "negative":
      return [{ kind: "savings_withdrawal", amount: sign.magnitude }];
  }
};
