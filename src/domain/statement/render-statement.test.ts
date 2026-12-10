import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { renderStatement } from "./render-statement";

const date = PlainDate.of(2026, 12, 10).unwrap();
const expense = (name: string, amount: number, memo: string | null = null) => ({
  date,
  category: NonEmptyText.of(name).unwrap(),
  amount: Yen.input.positive(amount).unwrap(),
  memo: memo === null ? null : NonEmptyText.of(memo).unwrap(),
});
describe("サイクルの Markdown", () => {
  it("カテゴリ別に足し、途中補充と符号付き調整を分ける", () => {
    const rows = {
      expenses: [expense("食費", 10, "昼"), expense("本", 3), expense("食費", 7)],
      topUps: [expense("無関係", 50, "移動")],
    };
    expect(
      renderStatement(rows, {
        unrecorded: Yen.of(-2).unwrap(),
        externalDifference: Yen.of(4).unwrap(),
      }),
    ).toBe(`## 支出明細
- 2026-12-10 | 食費 | 昼 | 10円
- 2026-12-10 | 本 |  | 3円
- 2026-12-10 | 食費 |  | 7円

## カテゴリ別合計
- 食費：17円
- 本：3円

総合計：20円

## 途中補充
- 2026-12-10 | 移動 | 50円

## 調整分
- 未記録分：-2円
- 外部払い実績修正差額：4円`);
  });
  it("空のサイクルと差額ゼロ", () => {
    const rows = { expenses: [], topUps: [] };
    const empty = "## 支出明細\n\n## カテゴリ別合計\n\n総合計：0円";
    expect(renderStatement(rows, null)).toBe(empty);
    expect(renderStatement(rows, { unrecorded: Yen.zero, externalDifference: Yen.zero })).toBe(
      empty,
    );
    expect(
      renderStatement(rows, { unrecorded: Yen.zero, externalDifference: Yen.of(-1).unwrap() }),
    ).toBe(`${empty}\n\n## 調整分\n- 外部払い実績修正差額：-1円`);
  });
  it("利用者のテキストは一行に収め、ASCII 句読点をエスケープする", () => {
    const symbols = Array.from({ length: 94 }, (_, i) => String.fromCharCode(i + 33)).join("");
    const escaped = Array.from(symbols, (c) => (/[a-z0-9]/i.test(c) ? c : `\\${c}`)).join("");
    const row = expense(symbols, 1, "A\t \nB  C");
    const output = renderStatement({ expenses: [row], topUps: [] }, null);
    expect(output).toContain(`| ${escaped} | A B C | 1円`);
    expect(output).toContain(`- ${escaped}：1円`);
  });
});
