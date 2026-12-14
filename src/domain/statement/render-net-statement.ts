import { PlainDate } from "../calendar/plain-date";
import type { SpentAmount } from "../expense/spent-amount";
import type { Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

export type StatementRow = {
  readonly date: PlainDate;
  readonly category: NonEmptyText;
  readonly memo: NonEmptyText | null;
  readonly spent: SpentAmount;
};

const numberFormat = new Intl.NumberFormat("ja-JP");

const formatNumber = (n: number): string => numberFormat.format(n);
const formatYen = (n: number): string => `${formatNumber(n)}円`;

// テキスト内の改行を畳み、Markdown の記号は文字として表示する。
const literal = (value: string): string =>
  value.replaceAll(/\s+/gu, " ").replaceAll(/[!-/:-@[-`{-~]/gu, "\\$&");

const renderAmount = (spent: SpentAmount): string =>
  spent.pointsUsed > 0
    ? `${formatYen(spent.amount)}（元 ${formatYen(spent.amount + spent.pointsUsed)}、ポイント ${formatNumber(spent.pointsUsed)}）`
    : formatYen(spent.amount);

/**
 * 1 サイクル分の支出明細と記録漏れから、チャットに貼れる Markdown 本文を作る（要件 §5.7、domain-design §4.5）。
 * rows は発生日・登録 ID の昇順で並んでいる前提とする。
 */
export const renderStatement = (rows: readonly StatementRow[], adjustment: Yen | null): string => {
  const totals = new Map<string, number>();
  for (const row of rows) {
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.spent.amount);
  }
  const grandTotal = Array.from(totals.values()).reduce((sum, amount) => sum + amount, 0);
  const adjustmentSection =
    adjustment === null || adjustment === 0
      ? []
      : ["", "## 調整分", `- 記録漏れ：${formatYen(adjustment)}`];

  return [
    "## 支出明細",
    ...rows.map(
      (row) =>
        `- ${PlainDate.toIsoString(row.date)} | ${literal(row.category)} | ${literal(row.memo ?? "")} | ${renderAmount(row.spent)}`,
    ),
    "",
    "## カテゴリ別合計",
    ...Array.from(totals, ([name, amount]) => `- ${literal(name)}：${formatYen(amount)}`),
    "",
    `総合計：${formatYen(grandTotal)}`,
    ...adjustmentSection,
  ].join("\n");
};
