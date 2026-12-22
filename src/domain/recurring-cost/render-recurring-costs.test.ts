import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { Month } from "../calendar/month";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { CostGroup, RecurringCostEntry } from "./recurring-cost";
import { renderRecurringCosts } from "./render-recurring-costs";

const today = PlainDate.of(2026, 12, 23).unwrap();

const common = (name: string, costGroup: CostGroup, chargeDay: number, archived = false) => ({
  id: Id.of<"RecurringCost">(1).unwrap(),
  name: NonEmptyText.of(name).unwrap(),
  costGroup,
  chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  archivedAt: archived ? Instant.of(0).unwrap() : null,
});
const fixed = (amount: number, base = common("家賃", "living", 27)): RecurringCostEntry => ({
  ...base,
  kind: "fixed",
  amount: Yen.bounded(amount).unwrap(),
});
const annual = (
  annualAmount: number,
  base = common("サービスA", "subscription", 15),
): RecurringCostEntry => ({
  ...base,
  kind: "annual_reserve",
  annualAmount: Yen.input.positive(annualAmount).unwrap(),
  renewalMonth: Month.of(11).unwrap(),
});
const estimated = (
  kind: "variable" | "occasional",
  amount: number | null,
  base = common("電気代", "living", 31),
): RecurringCostEntry => ({
  ...base,
  kind,
  referenceAmount: amount === null ? null : Yen.bounded(amount).unwrap(),
});

const lineOf = (markdown: string, start: string) =>
  markdown.split("\n").find((line) => line.startsWith(start)) ?? "";
const fixedLine = (markdown: string) => lineOf(markdown, "- 毎月定額の合計");
const annualLine = (markdown: string) => lineOf(markdown, "- 年払いの合計");
const variableLine = (markdown: string) => lineOf(markdown, "- 毎月変動の目安の合計");

describe("renderRecurringCosts（定期支出マスタの出力）", () => {
  it("例：使用中の 4 種の発生パターンを、登録した額のまま、用語の説明・合計とともに出し、アーカイブ済みは除く", () => {
    const markdown = renderRecurringCosts(
      [
        fixed(80_000),
        fixed(20_000, common("借り入れ", "debt_minimum", 5)),
        fixed(980, common("解約した動画", "subscription", 1, true)),
        annual(5_000),
        estimated("variable", 8_000),
        estimated("variable", null, common("ガス代", "living", 10)),
        estimated("occasional", 6_000, common("水道代", "other", 20)),
      ],
      today,
    );
    expect(markdown).toBe(`# 定期支出マスタ（2026-12-23 時点）

家計アプリに登録している、決まった支払い（定期支出）の一覧です。日々の買い物、単発の大きな支払い、収入、解約や完済をしたものは含みません。

## 読み方
- 各行は「項目名 | 区分 | 発生パターン | 金額 | 引き落とし日」の順です。金額の単位は日本円です。
- 毎月定額：毎月、同じ額を支払います。
- 年払い：年に1回、年額をまとめて支払います。
- 毎月変動：毎月支払いますが、額は月によって変わります。目安は見込みの額で、実際に支払った額ではありません。
- 不定期：支払いのない月があります。目安は、支払いがあるときの1回分の見込みの額です。
- 引き落とし日：口座から引き落とされる日か、カードで決済される日です。その月にない日（31日など）は月末日です。
- 区分の「最低返済」：借り入れや奨学金の、毎月の最低返済額です。残高と金利は登録していません。

## 定期支出（6件）
- 家賃 | 生活費 | 毎月定額 | 毎月 80,000円 | 引き落とし日：毎月27日
- 借り入れ | 最低返済 | 毎月定額 | 毎月 20,000円 | 引き落とし日：毎月5日
- サービスA | サブスク | 年払い | 年額 5,000円 | 引き落とし日：毎年11月15日
- 電気代 | 生活費 | 毎月変動 | 目安 8,000円 | 引き落とし日：毎月31日
- ガス代 | 生活費 | 毎月変動 | 目安なし | 引き落とし日：毎月10日
- 水道代 | その他 | 不定期 | 目安 6,000円 | 引き落とし日：発生した月の20日

## 合計
- 毎月定額の合計（1か月分）：100,000円
- 年払いの合計（1年分）：5,000円
- 毎月変動の目安の合計（1か月分）：8,000円（目安なしの 1件は含まない）
- 不定期の項目は、どの合計にも含まない`);
  });

  it("0 件の一覧は「なし」と書き、目安なしがなければ注記を付けない", () => {
    const markdown = renderRecurringCosts([], today);
    expect(markdown).toContain("## 定期支出（0件）\n- なし\n");
    expect(renderRecurringCosts([fixed(980, common("済", "other", 1, true))], today)).toBe(
      markdown,
    );
    expect(variableLine(markdown)).toBe("- 毎月変動の目安の合計（1か月分）：0円");
  });

  it("項目名は一行に収め、Markdown の記号をエスケープする", () => {
    const markdown = renderRecurringCosts([fixed(1, common("A|\n*B*", "other", 1))], today);
    expect(markdown).toContain("- A\\| \\*B\\* | その他 |");
  });

  it("発生パターンごとの合計は、ほかのパターンとアーカイブ済みに動かされない", () => {
    const arbAmounts = fc.array(fc.integer({ min: 1, max: 100_000_000 }), { maxLength: 5 });
    const total = (amounts: readonly number[]) => amounts.reduce((t, n) => t + n, 0);
    const number = (line: string) => Number(line.split("：")[1]?.replaceAll(/[^0-9]/gu, ""));
    fc.assert(
      fc.property(arbAmounts, arbAmounts, arbAmounts, (monthly, yearly, variable) => {
        const markdown = renderRecurringCosts(
          [
            ...monthly.map((n) => fixed(n)),
            ...yearly.map((n) => annual(n)),
            ...variable.map((n) => estimated("variable", n)),
            estimated("occasional", 7),
            fixed(7, common("済", "other", 1, true)),
            annual(7, common("済", "other", 1, true)),
            estimated("variable", 7, common("済", "other", 1, true)),
          ],
          today,
        );
        expect(number(fixedLine(markdown))).toBe(total(monthly));
        expect(number(annualLine(markdown))).toBe(total(yearly));
        expect(number(variableLine(markdown))).toBe(total(variable));
      }),
    );
  });
});
