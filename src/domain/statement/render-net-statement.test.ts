import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { spentAmount } from "../expense/spent-amount";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { renderStatement, type StatementRow } from "./render-net-statement";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();

const row = (
  d: PlainDate,
  category: string,
  amount: number,
  pointsUsed: number,
  memo: string | null = null,
): StatementRow => ({
  date: d,
  category: text(category),
  memo: memo === null ? null : text(memo),
  spent: spentAmount(yen(amount), yen(pointsUsed)).unwrap(),
});

describe("renderStatement（要件 §5.7、domain-design §4.5）", () => {
  it("支出明細・ポイント併記・カテゴリ別合計（初出順）・総合計・記録漏れ調整分を出力する", () => {
    const rows = [
      row(date(2026, 12, 10), "食費", 1_000, 200, "スーパー"),
      row(date(2026, 12, 11), "昼ごはん", 0, 500),
      row(date(2026, 12, 12), "食費", 700, 0, "パン"),
    ];
    expect(renderStatement(rows, Yen.of(2_000).unwrap())).toBe(`## 支出明細
- 2026-12-10 | 食費 | スーパー | 1,000円（元 1,200円、ポイント 200）
- 2026-12-11 | 昼ごはん |  | 0円（元 500円、ポイント 500）
- 2026-12-12 | 食費 | パン | 700円

## カテゴリ別合計
- 食費：1,700円
- 昼ごはん：0円

総合計：1,700円

## 調整分
- 記録漏れ：2,000円`);
  });

  it("空のサイクル・調整分なし（null と 0 円）・負の記録漏れ", () => {
    const empty = "## 支出明細\n\n## カテゴリ別合計\n\n総合計：0円";
    expect(renderStatement([], null)).toBe(empty);
    expect(renderStatement([], Yen.zero)).toBe(empty);
    expect(renderStatement([], Yen.of(-1_500).unwrap())).toBe(
      `${empty}\n\n## 調整分\n- 記録漏れ：-1,500円`,
    );
  });

  it("利用者のテキストは一行に収め、ASCII 句読点をエスケープする", () => {
    const symbols = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33)).join("");
    const escaped = Array.from(symbols, (c) => (/[a-z0-9]/i.test(c) ? c : `\\${c}`)).join("");
    const r = row(date(2026, 12, 10), symbols, 1, 0, "A\t \nB  C");
    const output = renderStatement([r], null);
    expect(output).toContain(`| ${escaped} | A B C | 1円`);
    expect(output).toContain(`- ${escaped}：1円`);
  });

  it("性質：カテゴリ別合計の和は総合計と一致し、ポイントだけを変えても合計の行が変わらない", () => {
    const arbRow = fc.record({
      category: fc.constantFrom("食費", "昼ごはん", "日用品"),
      amount: fc.integer({ min: 1, max: 100_000 }),
      points: fc.integer({ min: 0, max: 100_000 }),
      extraPoints: fc.integer({ min: 0, max: 100_000 }),
    });
    fc.assert(
      fc.property(
        fc.array(arbRow, { minLength: 1, maxLength: 10 }),
        fc.option(fc.integer({ min: -50_000, max: 50_000 })),
        (items, adj) => {
          const baseRows = items.map((x) =>
            row(date(2026, 12, 10), x.category, x.amount, x.points),
          );
          const changedPointRows = items.map((x) =>
            row(date(2026, 12, 10), x.category, x.amount, x.extraPoints),
          );
          const adjustment = adj === null ? null : Yen.of(adj).unwrap();

          const out1 = renderStatement(baseRows, adjustment);
          const out2 = renderStatement(changedPointRows, adjustment);

          const summaryTail = (md: string) => md.slice(md.indexOf("## カテゴリ別合計"));
          expect(summaryTail(out1)).toBe(summaryTail(out2));

          const categoryLines = out1
            .slice(
              out1.indexOf("## カテゴリ別合計") + "## カテゴリ別合計\n".length,
              out1.indexOf("\n\n総合計："),
            )
            .split("\n");
          const sumCategories = categoryLines.reduce((sum, line) => {
            const valStr = line.slice(line.indexOf("：") + 1, -1).replaceAll(",", "");
            return sum + Number(valStr);
          }, 0);
          const expectedGrandTotal = items.reduce((sum, x) => sum + x.amount, 0);
          expect(sumCategories).toBe(expectedGrandTotal);
          expect(out1).toContain(
            `総合計：${new Intl.NumberFormat("ja-JP").format(expectedGrandTotal)}円`,
          );
        },
      ),
    );
  });
});
