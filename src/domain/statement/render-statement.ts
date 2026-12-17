import { PlainDate } from "../calendar/plain-date";
import type { SpentAmount } from "../expense/spent-amount";
import type { ExpenseId } from "../ids";
import type { Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

/** 明細の 1 件。1 サイクル分の支出（要件 §5.7） */
export type StatementRow = {
  readonly id: ExpenseId;
  readonly date: PlainDate;
  readonly category: NonEmptyText;
  readonly memo: NonEmptyText | null;
  readonly spent: SpentAmount;
};

// 利用者のテキストは、改行を含む空白の連続を 1 つにまとめ、Markdown の記号は文字として表示する
const literal = (value: string): string =>
  value.replaceAll(/\s+/gu, " ").replaceAll(/[!-/:-@[-`{-~]/gu, "\\$&");

/** 3 桁ごとにカンマを入れる（例：-12,000） */
const digits = (n: number): string => String(n).replaceAll(/\B(?=(\d{3})+(?!\d))/gu, ",");

/** 金額は支出額。ポイントを使った明細は、元の金額と使ったポイントを併記する（要件 §5.7） */
const amountText = ({ amount, pointsUsed }: SpentAmount): string =>
  pointsUsed === 0
    ? `${digits(amount)}円`
    : `${digits(amount)}円（元 ${digits(amount + pointsUsed)}円、ポイント ${digits(pointsUsed)}）`;

const rowText = (row: StatementRow): string =>
  `- ${PlainDate.toIsoString(row.date)} | ${literal(row.category)} | ${literal(row.memo ?? "")} | ${amountText(row.spent)}`;

/**
 * 1 サイクル分の支出と、精算の調整分から、Markdown の明細を作る（要件 §5.7、domain-design §4.5）。
 * 1. 支出明細：発生日の昇順、同じ日は登録 ID の昇順
 * 2. カテゴリ別合計：支出明細に初めて出てきた順
 * 3. 総合計：支出額の合計。ポイントも調整分も含めない
 * 4. 調整分：精算が完了したサイクル（adjustment が null でない）で、記録漏れが 0 円でないときだけ
 * 総合計に調整分を足すと、精算履歴の変動費の実績合計と一致する。
 * 合計は表示のための数で、ほかの計算には使わない。
 */
export const renderStatement = (rows: readonly StatementRow[], adjustment: Yen | null): string => {
  const sorted = rows.toSorted((a, b) => a.date - b.date || a.id - b.id);
  const totals = new Map<NonEmptyText, number>();
  for (const row of sorted) {
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.spent.amount);
  }
  const total = sorted.reduce((sum, row) => sum + row.spent.amount, 0);
  return [
    "## 支出明細",
    ...sorted.map(rowText),
    "",
    "## カテゴリ別合計",
    ...Array.from(totals, ([name, amount]) => `- ${literal(name)}：${digits(amount)}円`),
    "",
    `総合計：${digits(total)}円`,
    ...(adjustment === null || adjustment === 0
      ? []
      : ["", "## 調整分", `- 記録漏れ：${digits(adjustment)}円`]),
  ].join("\n");
};
