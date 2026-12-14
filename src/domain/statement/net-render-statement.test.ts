import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { spentAmount } from "../expense/spent-amount";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { renderStatement, type StatementRow } from "./net-render-statement";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const row = (
  id: number,
  day: PlainDate,
  category: string,
  amount: number,
  points = 0,
  memo: string | null = null,
): StatementRow => ({
  id: Id.of<"Expense">(id).unwrap(),
  date: day,
  category: NonEmptyText.of(category).unwrap(),
  memo: memo === null ? null : NonEmptyText.of(memo).unwrap(),
  spent: spentAmount(Yen.bounded(amount).unwrap(), Yen.bounded(points).unwrap()).unwrap(),
});

describe("renderStatement（明細の出力。要件 §5.7、domain-design §4.5）", () => {
  it("例：ポイントを併記し、発生日・登録 ID の順に並べ、記録漏れを調整分に出す", () => {
    const rows = [
      row(3, date(2026, 12, 11), "外食", 1_000, 200, "昼"),
      row(2, date(2026, 12, 10), "食費", 12_345),
      row(1, date(2026, 12, 11), "食費", 0, 300),
    ];
    expect(renderStatement(rows, Yen.of(2_000).unwrap())).toBe(`## 支出明細
- 2026-12-10 | 食費 |  | 12,345円
- 2026-12-11 | 食費 |  | 0円（元 300円、ポイント 300）
- 2026-12-11 | 外食 | 昼 | 1,000円（元 1,200円、ポイント 200）

## カテゴリ別合計
- 食費：12,345円
- 外食：1,000円

総合計：13,345円

## 調整分
- 記録漏れ：2,000円`);
  });

  it("精算していないサイクルと、記録漏れ 0 円では調整分を出さない。マイナスはそのまま出す", () => {
    const empty = "## 支出明細\n\n## カテゴリ別合計\n\n総合計：0円";
    expect(renderStatement([], null)).toBe(empty);
    expect(renderStatement([], Yen.zero)).toBe(empty);
    expect(renderStatement([], Yen.of(-1_234_567).unwrap())).toBe(
      `${empty}\n\n## 調整分\n- 記録漏れ：-1,234,567円`,
    );
  });

  it("利用者のテキストは一行に収め、ASCII 句読点をエスケープする", () => {
    const output = renderStatement([row(1, date(2026, 12, 10), "a|b", 1, 0, "A\t \nB  *C*")], null);
    expect(output).toContain("- 2026-12-10 | a\\|b | A B \\*C\\* | 1円");
    expect(output).toContain("- a\\|b：1円");
  });

  const arbRow = fc
    .tuple(
      fc.integer({ min: 1, max: 1000 }),
      fc.nat(30),
      fc.constantFrom("食費", "外食", "日用品"),
      fc.nat(100_000),
      fc.nat(1_000),
    )
    .filter(([, , , amount, points]) => amount + points > 0)
    .map(([id, d, c, amount, points]) =>
      row(id, PlainDate.addDays(date(2026, 12, 1), d).unwrap(), c, amount, points),
    );
  const totalLine = (s: string) => s.split("\n").find((line) => line.startsWith("総合計"));
  const categoryLines = (s: string) => {
    const lines = s.split("\n");
    const from = lines.indexOf("## カテゴリ別合計") + 1;
    return lines.slice(from, lines.indexOf("", from));
  };
  const number = (line: string) => Number(line.replaceAll(/[^0-9-]/gu, ""));

  it("カテゴリ別の合計の和が、調整分を含まない総合計と一致する", () => {
    fc.assert(
      fc.property(
        fc.array(arbRow, { maxLength: 10 }),
        fc.integer({ min: -10_000, max: 10_000 }),
        (rows, adj) => {
          const s = renderStatement(rows, Yen.of(adj).unwrap());
          const sum = categoryLines(s).reduce(
            (t, line) => t + number(line.split("：")[1] ?? ""),
            0,
          );
          expect(number(totalLine(s) ?? "")).toBe(sum);
          expect(sum).toBe(rows.reduce((t, r) => t + r.spent.amount, 0));
        },
      ),
    );
  });

  it("ポイントだけを変えた入力に対して、合計の行が変わらない", () => {
    fc.assert(
      fc.property(fc.array(arbRow, { maxLength: 10 }), fc.nat(1_000), (rows, points) => {
        const changed = rows.map((r) => ({
          ...r,
          spent: spentAmount(
            r.spent.amount,
            Yen.bounded(r.spent.amount === 0 ? points + 1 : points).unwrap(),
          ).unwrap(),
        }));
        const a = renderStatement(rows, null);
        const b = renderStatement(changed, null);
        expect(categoryLines(b)).toEqual(categoryLines(a));
        expect(totalLine(b)).toBe(totalLine(a));
      }),
    );
  });
});
