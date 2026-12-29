import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { spentAmount } from "../expense/spent-amount";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { renderStatement, type StatementRow } from "./render-statement";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const row = (
  id: number,
  day: PlainDate,
  category: string,
  amount: number,
  points = 0,
  memo: string | null = null,
  fromSavings = false,
): StatementRow => ({
  id: Id.of<"Expense">(id).unwrap(),
  date: day,
  category: NonEmptyText.of(category).unwrap(),
  memo: memo === null ? null : NonEmptyText.of(memo).unwrap(),
  spent: spentAmount(Yen.bounded(amount).unwrap(), Yen.bounded(points).unwrap()).unwrap(),
  fromSavings,
});

describe("renderStatement（明細の出力。要件 §5.7、domain-design §4.5）", () => {
  it("例 1：記録漏れも貯金から出した額もあるとき、見出しに注記を添え合計欄に 4 行出す", () => {
    const rows = [
      row(1, date(2026, 12, 10), "食費", 12_000),
      row(2, date(2026, 12, 11), "家電", 100_000, 0, "洗濯機", true),
      row(3, date(2026, 12, 12), "外食", 3_000, 0, "昼"),
    ];
    expect(renderStatement(rows, Yen.of(2_000).unwrap())).toBe(`## 支出明細
- 2026-12-10 | 食費 |  | 12,000円
- 2026-12-11 | 家電 | 洗濯機 | 100,000円（貯金から）
- 2026-12-12 | 外食 | 昼 | 3,000円

## カテゴリ別合計（貯金から出した分を除く）
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円
- 記録漏れ：2,000円
- 貯金から出した額：100,000円
- 使った額の全部：117,000円`);
  });

  it("例 2：記録漏れも貯金から出した額もないとき（0 円・精算前）は普段の支出だけ出す", () => {
    const rows = [
      row(1, date(2026, 12, 10), "食費", 12_000),
      row(2, date(2026, 12, 12), "外食", 3_000, 0, "昼"),
    ];
    const expected = `## 支出明細
- 2026-12-10 | 食費 |  | 12,000円
- 2026-12-12 | 外食 | 昼 | 3,000円

## カテゴリ別合計
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円`;
    expect(renderStatement(rows, Yen.zero)).toBe(expected);
    expect(renderStatement(rows, null)).toBe(expected);
  });

  it("例 3：記録漏れと貯金から出した額の組み合わせに応じて見出しと合計の各行を出し分ける", () => {
    const regularRows = [
      row(1, date(2026, 12, 10), "食費", 12_000),
      row(3, date(2026, 12, 12), "外食", 3_000, 0, "昼"),
    ];
    const withSavingsRows = [
      ...regularRows,
      row(2, date(2026, 12, 11), "家電", 100_000, 0, "洗濯機", true),
    ];

    const summaryPart = (s: string) => s.slice(s.indexOf("## カテゴリ別合計"));

    expect(summaryPart(renderStatement(regularRows, Yen.of(2_000).unwrap()))).toBe(
      `## カテゴリ別合計
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円
- 記録漏れ：2,000円
- 使った額の全部：17,000円`,
    );

    expect(summaryPart(renderStatement(regularRows, Yen.of(-2_000).unwrap()))).toBe(
      `## カテゴリ別合計
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円
- 記録漏れ：-2,000円
- 使った額の全部：13,000円`,
    );

    const savingsOnlyExpected = `## カテゴリ別合計（貯金から出した分を除く）
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円
- 貯金から出した額：100,000円
- 使った額の全部：115,000円`;
    expect(summaryPart(renderStatement(withSavingsRows, Yen.zero))).toBe(savingsOnlyExpected);
    expect(summaryPart(renderStatement(withSavingsRows, null))).toBe(savingsOnlyExpected);

    expect(summaryPart(renderStatement(withSavingsRows, Yen.of(-2_000).unwrap()))).toBe(
      `## カテゴリ別合計（貯金から出した分を除く）
- 食費：12,000円
- 外食：3,000円

## 合計
- 普段の支出：15,000円
- 記録漏れ：-2,000円
- 貯金から出した額：100,000円
- 使った額の全部：113,000円`,
    );
  });

  it("ポイントを併記し、発生日・登録 ID の順に並べ、ポイントと貯金からを併用しても正しく出す", () => {
    const rows = [
      row(3, date(2026, 12, 11), "外食", 1_000, 200, "昼"),
      row(2, date(2026, 12, 10), "食費", 12_345),
      row(1, date(2026, 12, 11), "食費", 0, 300),
      row(4, date(2026, 12, 12), "外食", 3_000, 500, "旅行", true),
      row(5, date(2026, 12, 12), "外食", 0, 500, "全額ポイント", true),
    ];
    expect(renderStatement(rows, Yen.of(2_000).unwrap())).toBe(`## 支出明細
- 2026-12-10 | 食費 |  | 12,345円
- 2026-12-11 | 食費 |  | 0円（元 300円、ポイント 300）
- 2026-12-11 | 外食 | 昼 | 1,000円（元 1,200円、ポイント 200）
- 2026-12-12 | 外食 | 旅行 | 3,000円（元 3,500円、ポイント 500、貯金から）
- 2026-12-12 | 外食 | 全額ポイント | 0円（元 500円、ポイント 500、貯金から）

## カテゴリ別合計（貯金から出した分を除く）
- 食費：12,345円
- 外食：1,000円

## 合計
- 普段の支出：13,345円
- 記録漏れ：2,000円
- 貯金から出した額：3,000円
- 使った額の全部：18,345円`);
  });

  it("印を付けた支出の合計が 0 円（全額ポイント払いのみ）なら、括弧書き・貯金から出した額・使った額の全部を出さない", () => {
    const output = renderStatement([row(1, date(2026, 12, 10), "食費", 0, 500, null, true)], null);
    expect(output).toBe(`## 支出明細
- 2026-12-10 | 食費 |  | 0円（元 500円、ポイント 500、貯金から）

## カテゴリ別合計

## 合計
- 普段の支出：0円`);
  });

  it("支出が 1 件もないとき普段の支出 0 円を出し、マイナスの記録漏れはそのまま出す", () => {
    const empty = "## 支出明細\n\n## カテゴリ別合計\n\n## 合計\n- 普段の支出：0円";
    expect(renderStatement([], null)).toBe(empty);
    expect(renderStatement([], Yen.zero)).toBe(empty);
    expect(renderStatement([], Yen.of(-1_234_567).unwrap())).toBe(
      `${empty}\n- 記録漏れ：-1,234,567円\n- 使った額の全部：-1,234,567円`,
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
      fc.boolean(),
    )
    .filter(([, , , amount, points]) => amount + points > 0)
    .map(([id, d, c, amount, points, fromSavings]) =>
      row(
        id,
        PlainDate.addDays(date(2026, 12, 1), d).unwrap(),
        c,
        amount,
        points,
        null,
        fromSavings,
      ),
    );
  const arbAdjustment = fc.option(fc.integer({ min: -10_000, max: 10_000 }), { nil: null });
  const findLine = (s: string, prefix: string) =>
    s.split("\n").find((line) => line.startsWith(prefix));
  const categoryHeading = (s: string) =>
    s.split("\n").find((line) => line.startsWith("## カテゴリ別合計"));
  const categoryLines = (s: string) => {
    const lines = s.split("\n");
    const from = lines.findIndex((line) => line.startsWith("## カテゴリ別合計")) + 1;
    return lines.slice(from, lines.indexOf("", from));
  };
  const summaryLines = (s: string) => {
    const lines = s.split("\n");
    return lines.slice(lines.indexOf("## 合計"));
  };
  const number = (line: string) => Number(line.replaceAll(/[^0-9-]/gu, ""));

  it("カテゴリ別合計の和 ＝ 普段の支出、普段の支出 ＋ 記録漏れ ＝ 変動費の実績合計、使った額の全部 ＝ 支出額の合計 ＋ 記録漏れ", () => {
    fc.assert(
      fc.property(fc.array(arbRow, { maxLength: 10 }), arbAdjustment, (rows, adj) => {
        const s = renderStatement(rows, adj === null ? null : Yen.of(adj).unwrap());
        const unrecorded = adj ?? 0;
        const categorySum = categoryLines(s).reduce(
          (t, line) => t + number(line.split("：")[1] ?? ""),
          0,
        );
        const regularTotal = number(findLine(s, "- 普段の支出：")?.split("：")[1] ?? "");
        const expenseTotal = rows.reduce((t, r) => t + r.spent.amount, 0);
        const fromSavingsTotal = rows
          .filter((r) => r.fromSavings)
          .reduce((t, r) => t + r.spent.amount, 0);
        const variableActualTotal = expenseTotal - fromSavingsTotal + unrecorded;

        expect(regularTotal).toBe(categorySum);
        expect(regularTotal + unrecorded).toBe(variableActualTotal);
        expect(categoryHeading(s)).toBe(
          fromSavingsTotal > 0
            ? "## カテゴリ別合計（貯金から出した分を除く）"
            : "## カテゴリ別合計",
        );

        const unrecordedLine = findLine(s, "- 記録漏れ：");
        if (unrecorded !== 0) {
          expect(number(unrecordedLine?.split("：")[1] ?? "")).toBe(unrecorded);
        } else {
          expect(unrecordedLine).toBeUndefined();
        }

        const fromSavingsLine = findLine(s, "- 貯金から出した額：");
        if (fromSavingsTotal > 0) {
          expect(number(fromSavingsLine?.split("：")[1] ?? "")).toBe(fromSavingsTotal);
        } else {
          expect(fromSavingsLine).toBeUndefined();
        }

        const allSpentLine = findLine(s, "- 使った額の全部：");
        if (unrecorded !== 0 || fromSavingsTotal > 0) {
          expect(number(allSpentLine?.split("：")[1] ?? "")).toBe(expenseTotal + unrecorded);
        } else {
          expect(allSpentLine).toBeUndefined();
        }
      }),
    );
  });

  it("ポイントだけを変えた入力に対して、合計の行が変わらない", () => {
    fc.assert(
      fc.property(
        fc.array(arbRow, { maxLength: 10 }),
        arbAdjustment,
        fc.nat(1_000),
        (rows, adj, points) => {
          const changed = rows.map((r) => ({
            ...r,
            spent: spentAmount(
              r.spent.amount,
              Yen.bounded(r.spent.amount === 0 ? points + 1 : points).unwrap(),
            ).unwrap(),
          }));
          const yenAdj = adj === null ? null : Yen.of(adj).unwrap();
          const a = renderStatement(rows, yenAdj);
          const b = renderStatement(changed, yenAdj);
          expect(categoryHeading(b)).toBe(categoryHeading(a));
          expect(categoryLines(b)).toEqual(categoryLines(a));
          expect(summaryLines(b)).toEqual(summaryLines(a));
        },
      ),
    );
  });
});
