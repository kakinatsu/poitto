import { PlainDate } from "../calendar/plain-date";
import type { PositiveBoundedYen, Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";

type Entry = {
  readonly date: PlainDate;
  readonly amount: PositiveBoundedYen;
  readonly memo: NonEmptyText | null;
};
export type StatementRows = {
  readonly expenses: readonly (Entry & { readonly category: NonEmptyText })[];
  readonly topUps: readonly Entry[];
};
export type Adjustments = { readonly unrecorded: Yen; readonly externalDifference: Yen };

// テキスト内の改行を畳み、Markdown の記号は文字として表示する。
const literal = (value: string) =>
  value.replaceAll(/\s+/gu, " ").replaceAll(/[!-/:-@[-`{-~]/gu, "\\$&");
const detail = (row: Entry) => `${literal(row.memo ?? "")} | ${row.amount}円`;

export const renderStatement = (rows: StatementRows, adjustments: Adjustments | null): string => {
  const totals = new Map<string, number>();
  for (const row of rows.expenses) {
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.amount);
  }
  const adjustmentRows =
    adjustments === null
      ? []
      : [
          ["未記録分", adjustments.unrecorded],
          ["外部払い実績修正差額", adjustments.externalDifference],
        ]
          .filter(([, amount]) => amount !== 0)
          .map(([label, amount]) => `- ${label}：${amount}円`);
  return [
    "## 支出明細",
    ...rows.expenses.map(
      (row) => `- ${PlainDate.toIsoString(row.date)} | ${literal(row.category)} | ${detail(row)}`,
    ),
    "",
    "## カテゴリ別合計",
    ...Array.from(totals, ([name, amount]) => `- ${literal(name)}：${amount}円`),
    "",
    `総合計：${Array.from(totals.values()).reduce((sum, amount) => sum + amount, 0)}円`,
    ...(rows.topUps.length === 0
      ? []
      : [
          "",
          "## 途中補充",
          ...rows.topUps.map((row) => `- ${PlainDate.toIsoString(row.date)} | ${detail(row)}`),
        ]),
    ...(adjustmentRows.length === 0 ? [] : ["", "## 調整分", ...adjustmentRows]),
  ].join("\n");
};
