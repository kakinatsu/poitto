import { PlainDate } from "../calendar/plain-date";
import type { SpentAmount } from "../expense/spent-amount";
import type { ExpenseId } from "../ids";
import type { Yen } from "../money/yen";
import type { NonEmptyText } from "../non-empty-text";
import { digits, literal } from "./markdown-text";

/** 明細の 1 件。1 サイクル分の支出（要件 §5.7） */
export type StatementRow = {
  readonly id: ExpenseId;
  readonly date: PlainDate;
  readonly category: NonEmptyText;
  readonly memo: NonEmptyText | null;
  readonly spent: SpentAmount;
  readonly fromSavings: boolean;
};

/** 金額は支出額。ポイントや「貯金から」の印があれば併記する（要件 §5.7） */
const amountText = ({ amount, pointsUsed }: SpentAmount, fromSavings: boolean): string => {
  const notes = [
    ...(pointsUsed === 0
      ? []
      : [`元 ${digits(amount + pointsUsed)}円`, `ポイント ${digits(pointsUsed)}`]),
    ...(fromSavings ? ["貯金から"] : []),
  ];
  return notes.length === 0 ? `${digits(amount)}円` : `${digits(amount)}円（${notes.join("、")}）`;
};

const rowText = (row: StatementRow): string =>
  `- ${PlainDate.toIsoString(row.date)} | ${literal(row.category)} | ${literal(row.memo ?? "")} | ${amountText(row.spent, row.fromSavings)}`;

/**
 * 1 サイクル分の支出と、精算の記録漏れから、Markdown の明細を作る（要件 §5.7、domain-design §4.5）。
 * 1. 支出明細：発生日の昇順、同じ日は登録 ID の昇順。貯金から出す印があれば「貯金から」を添える
 * 2. カテゴリ別合計：印のない支出だけ、支出明細に初めて出てきた順。貯金から出した額が 1 円以上あるときは見出しに「（貯金から出した分を除く）」を添える
 * 3. 合計：普段の支出（常に出す）、記録漏れ（精算済みで 0 円でないとき）、貯金から出した額（1 円以上のとき）、使った額の全部（記録漏れか貯金から出した額を出すとき）
 * 普段の支出に記録漏れを足すと、精算履歴の変動費の実績合計と一致する。
 * 合計は表示のための数で、ほかの計算には使わない。
 */
export const renderStatement = (rows: readonly StatementRow[], adjustment: Yen | null): string => {
  const sorted = rows.toSorted((a, b) => a.date - b.date || a.id - b.id);
  const regular = sorted.filter((row) => !row.fromSavings);
  const fromSavingsRows = sorted.filter((row) => row.fromSavings);
  const totals = new Map<NonEmptyText, number>();
  for (const row of regular) {
    totals.set(row.category, (totals.get(row.category) ?? 0) + row.spent.amount);
  }
  const regularTotal = regular.reduce((sum, row) => sum + row.spent.amount, 0);
  const fromSavingsTotal = fromSavingsRows.reduce((sum, row) => sum + row.spent.amount, 0);
  const unrecorded = adjustment ?? 0;
  const hasUnrecorded = unrecorded !== 0;
  const hasFromSavings = fromSavingsTotal > 0;
  return [
    "## 支出明細",
    ...sorted.map(rowText),
    "",
    hasFromSavings ? "## カテゴリ別合計（貯金から出した分を除く）" : "## カテゴリ別合計",
    ...Array.from(totals, ([name, amount]) => `- ${literal(name)}：${digits(amount)}円`),
    "",
    "## 合計",
    `- 普段の支出：${digits(regularTotal)}円`,
    ...(hasUnrecorded ? [`- 記録漏れ：${digits(unrecorded)}円`] : []),
    ...(hasFromSavings ? [`- 貯金から出した額：${digits(fromSavingsTotal)}円`] : []),
    ...(hasUnrecorded || hasFromSavings
      ? [`- 使った額の全部：${digits(regularTotal + unrecorded + fromSavingsTotal)}円`]
      : []),
  ].join("\n");
};
