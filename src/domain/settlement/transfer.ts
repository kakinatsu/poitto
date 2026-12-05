import { type PositiveYen, Yen, type YenSign } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import type { Allocation } from "./allocation";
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
  result: { readonly debitRefill: Yen; readonly allocation: Allocation },
  rule: SweepRule,
): readonly Transfer[] => [
  ...debitTransfers(result.debitRefill),
  ...allocationTransfers(result.allocation, rule),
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

const allocationTransfers = (allocation: Allocation, rule: SweepRule): readonly Transfer[] => {
  switch (allocation.kind) {
    case "deficit":
      // 赤字でも来月の予算枠は削らず、不足額を貯金から補填する（要件 §5.3-5）
      return [{ kind: "savings_withdrawal", amount: allocation.shortfall }];
    case "surplus":
      return [
        ...extraRepaymentTransfer(Yen.classify(allocation.extraRepayment), rule),
        ...savingsTransfer(Yen.classify(allocation.savings)),
      ];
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

const savingsTransfer = (sign: YenSign): readonly Transfer[] =>
  sign.kind === "positive" ? [{ kind: "savings", amount: sign.value }] : [];
