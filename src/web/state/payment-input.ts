// 記録と編集のシートの、金額とポイントの読み取り。
// 金額の欄には値段（ポイントを引く前の額）を入れてもらい、API に送る支出額（引いた後の額）に変換する
import { INPUT_AMOUNT_LIMIT } from "../../contract/amount";
import { parseYen } from "../format/yen";

export type PaymentInput =
  | { readonly ok: true; readonly amount: number; readonly pointsUsed: number }
  | { readonly ok: false; readonly field: "price" | "points"; readonly message: string };

const invalid = (field: "price" | "points", message: string): PaymentInput => ({
  ok: false,
  field,
  message,
});

export const readPayment = (priceText: string, pointsText: string): PaymentInput => {
  const price = parseYen(priceText);
  if (!price.ok || price.value < 1) {
    return invalid("price", "金額は 1 円以上 1 億円以下の整数で入れてください（例：1,000）。");
  }
  const points = pointsText.trim() === "" ? { ok: true as const, value: 0 } : parseYen(pointsText);
  if (!points.ok || points.value > INPUT_AMOUNT_LIMIT) {
    return invalid("points", "ポイントは 0 以上 1 億以下の整数で入れてください（例：200）。");
  }
  if (points.value > price.value) {
    return invalid("points", "ポイントは金額以下にしてください。");
  }
  const amount = price.value - points.value;
  if (amount > INPUT_AMOUNT_LIMIT) {
    return invalid("price", "金額は 1 円以上 1 億円以下の整数で入れてください（例：1,000）。");
  }
  return { ok: true, amount, pointsUsed: points.value };
};

/** 画面に出す支払額。ポイントを使っていないときは金額と同じなので出さない */
export const paidAmountToShow = (payment: PaymentInput): number | null =>
  payment.ok && payment.pointsUsed > 0 ? payment.amount : null;

/** 保存済みの支出額とポイントから、金額の欄に出す値段を戻す */
export const savedPriceText = (saved: {
  readonly amount: number;
  readonly pointsUsed: number;
}): string => String(saved.amount + saved.pointsUsed);
