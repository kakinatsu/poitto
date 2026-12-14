import { PlainDate } from "../calendar/plain-date";
import type { SpentAmount } from "../expense/spent-amount";
import type { ExpenseId } from "../ids";
import type { Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

type Row = {
  readonly id: ExpenseId;
  readonly date: PlainDate;
  readonly category: NonEmptyText;
  readonly memo: NonEmptyText | null;
  readonly spent: SpentAmount;
};
const literal = (value: string) =>
  value.replaceAll(/\s+/gu, " ").replaceAll(/[!-/:-@[-`{-~]/gu, "\\$&");

export const renderStatement = (
  rows: readonly Row[],
  adjustment: { readonly unrecorded: Yen } | null,
): string => {
  const ordered = rows.toSorted((a, b) => a.date - b.date || a.id - b.id);
  const totals = new Map<NonEmptyText, number>();
  for (const row of ordered)
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.spent.amount);
  return [
    "## 支出明細",
    ...ordered.map(({ date, category, memo, spent }) => {
      const points =
        spent.pointsUsed === 0
          ? ""
          : `（元 ${spent.amount + spent.pointsUsed}円、ポイント ${spent.pointsUsed}）`;
      return `- ${PlainDate.toIsoString(date)} | ${literal(category)} | ${literal(memo ?? "")} | ${spent.amount}円${points}`;
    }),
    "",
    "## カテゴリ別合計",
    ...Array.from(totals, ([category, amount]) => `- ${literal(category)}：${amount}円`),
    "",
    `総合計：${ordered.reduce((sum, row) => sum + row.spent.amount, 0)}円`,
    ...(adjustment && adjustment.unrecorded !== 0
      ? ["", "## 調整分", `- 記録漏れ：${adjustment.unrecorded}円`]
      : []),
  ].join("\n");
};
