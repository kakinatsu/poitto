import { z } from "zod";

// 金額のスキーマ（要件 §6 金額の制約・合計の上限）。数値は素の number のまま扱う（coding-guide §2.2）。
// Zod 4 の int() は安全な整数（Number.isSafeInteger）だけを受け付ける。
// 上限の値は domain の Yen.inputLimit・Yen.totalLimit と同じで、test/integration/contract-domain.test.ts で照合する。

/** 利用者が入力する金額の上限（1億円） */
export const INPUT_AMOUNT_LIMIT = 100_000_000;
/** 合計の上限（1兆円） */
export const TOTAL_AMOUNT_LIMIT = 1_000_000_000_000;

/** 1 以上の入力金額。日次支出・途中補充・年払いの年額・追加返済の固定額 */
export const positiveInputAmount = z.number().int().min(1).max(INPUT_AMOUNT_LIMIT);

/** 0 以上の入力金額。給料・臨時収入・実残高・枠・定期支出の実績など */
export const nonNegativeInputAmount = z.number().int().min(0).max(INPUT_AMOUNT_LIMIT);

/**
 * 0 以上で、合計の上限以下の金額。応答の合計（日次入力の合計・途中補充の合計など）と、
 * 精算ステップ 4 の外部払い実績に使う（要件 §6 外部払い実績：1億円の上限を適用しない）
 */
export const boundedAmount = z.number().int().min(0).max(TOTAL_AMOUNT_LIMIT);

/** 応答の 0 以上の計算結果（追加返済額・貯金額）。合計の上限は課さない */
export const nonNegativeAmount = z.number().int().min(0);

/** 応答の振替額。0 円の振替は作らない（domain-design §1.3） */
export const positiveAmount = z.number().int().min(1);

/** 応答の計算結果。符号付き（総スイープ額・未記録分・残り額など） */
export const signedAmount = z.number().int();
