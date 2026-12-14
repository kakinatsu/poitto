import type { Yen } from "../money/yen";

/** 記録漏れの確認ダイアログを出す下限（要件 §5.3-4） */
const CONFIRMATION_THRESHOLD = 5_000;

/** 記録漏れがマイナスか 5,000 円以上なら、確定前に確認を求める（要件 §5.3-4） */
export const needsUnrecordedConfirmation = (amount: Yen): boolean =>
  amount < 0 || amount >= CONFIRMATION_THRESHOLD;
