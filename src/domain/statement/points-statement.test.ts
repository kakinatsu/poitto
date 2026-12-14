import fc from "fast-check";
import { expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { spentAmount } from "../expense/spent-amount";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { renderStatement } from "./points-statement";

const y = (n: number) => Yen.input.nonNegative(n).unwrap();
it("支出額とポイントは両方ゼロのときだけ拒む", () =>
  fc.assert(
    fc.property(fc.nat(4), fc.nat(4), (a, p) => {
      expect(spentAmount(y(a), y(p)).isOk()).toBe(a + p > 0);
    }),
  ));
it("金額の和と並び順、ポイントの独立性と調整行", () =>
  fc.assert(
    fc.property(fc.nat(10000), fc.nat(10000), (amount, points) => {
      const row = {
        date: PlainDate.of(2026, 12, 2).unwrap(),
        id: Id.of<"Expense">(2).unwrap(),
        memo: null,
        category: NonEmptyText.of("食費").unwrap(),
        spent: { amount: y(amount), pointsUsed: y(points) },
      };
      const other = {
        ...row,
        id: Id.of<"Expense">(1).unwrap(),
        category: NonEmptyText.of("本").unwrap(),
        memo: NonEmptyText.of("A|B\nC").unwrap(),
        spent: { amount: y(3), pointsUsed: y(0) },
      };
      const result = renderStatement([row, other], { unrecorded: Yen.of(-2).unwrap() });
      expect(result.indexOf(" | 本 |")).toBeLessThan(result.indexOf(" | 食費 |"));
      expect(result).toContain("A\\|B C");
      expect(result).toContain(`- 本：3円\n- 食費：${amount}円\n\n総合計：${amount + 3}円`);
      expect(result.endsWith("## 調整分\n- 記録漏れ：-2円")).toBe(true);
      expect(result.includes("（元 ")).toBe(points > 0);
      for (const adjustment of [null, { unrecorded: Yen.zero }])
        expect(renderStatement([], adjustment)).not.toContain("調整分");
    }),
  ));
