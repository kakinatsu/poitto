import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { dateRangeBefore, weekdaysBetween } from "../calendar/weekday";
import { type BudgetBoxId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { type BudgetBox, cycleBudgetBox, weekAllowance } from "./budget-box";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const signed = (n: number): Yen => Yen.of(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const boxId = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();

describe("cycleBudgetBox（要件 §6、domain-design §3.1・§4.4）", () => {
  const lunch: BudgetBox = {
    kind: "weekday",
    id: boxId(1),
    name: text("昼ごはん"),
    dailyAmount: yen(600),
  };
  const other: BudgetBox = {
    kind: "period",
    id: boxId(2),
    name: text("それ以外"),
    cycleAmount: yen(38_000),
  };

  it("例：平日型（600円 × 21日 = 12,600円）と期間型（38,000円）", () => {
    // 2026-11-28（土）〜 2026-12-28（月）の前日（12/27）には、祝日の 11/23 後・年末年始前で平日が 20 日？
    // 2026-11-30（月）〜 2026-12-28（日）の 4 週間（祝日なし）＝ 20 日、2026-12-29（火）前日まで＝ 21 日
    expect(cycleBudgetBox(lunch, date(2026, 11, 30), date(2026, 12, 29))).toEqual({
      kind: "weekday",
      budgetBoxId: 1,
      dailyAmount: 600,
      cycleAmount: 12_600,
    });
    expect(cycleBudgetBox(other, date(2026, 11, 30), date(2026, 12, 29))).toEqual({
      kind: "period",
      budgetBoxId: 2,
      cycleAmount: 38_000,
    });
  });

  it("性質：weekday は dailyAmount × 平日数（目安日当日は含めない）、period はマスタ額のまま", () => {
    const start2026 = date(2026, 1, 1);
    const arbDate = fc
      .integer({ min: 0, max: 700 })
      .map((n) => PlainDate.addDays(start2026, n).unwrap());
    fc.assert(
      fc.property(
        arbDate,
        fc.integer({ min: 1, max: 45 }),
        fc.integer({ min: 0, max: Yen.inputLimit }),
        (start, span, amount) => {
          const target = PlainDate.addDays(start, span).unwrap();
          const wBox: BudgetBox = { ...lunch, dailyAmount: yen(amount) };
          const pBox: BudgetBox = { ...other, cycleAmount: yen(amount) };
          const wRes = cycleBudgetBox(wBox, start, target);
          const pRes = cycleBudgetBox(pBox, start, target);
          const expectedWeekdays = weekdaysBetween(dateRangeBefore(start, target));
          expect(wRes.cycleAmount).toBe(amount * expectedWeekdays);
          expect(pRes.cycleAmount).toBe(amount);
        },
      ),
    );
  });
});

describe("weekAllowance（要件 §6、domain-design §3.6・§4.4）", () => {
  it("例：月曜日の週初めに残り 21,000 円・目安日まで 21 日なら今週の枠は 7,000 円", () => {
    expect(weekAllowance(signed(21_000), date(2026, 12, 7), date(2026, 12, 28))).toBe(7_000);
  });

  it("サイクル途中の開始・最終週・目安日当日/超過・負の残りの切り捨て", () => {
    // 2026-12-09（水）〜 2026-12-27（19 日間）、今週（水〜日）は 5 日 → floor(38,000 × 5 ÷ 19) = 10,000
    expect(weekAllowance(signed(38_000), date(2026, 12, 9), date(2026, 12, 28))).toBe(10_000);
    // 最終週（月〜木、残り 4 日）→ 残り全部
    expect(weekAllowance(signed(5_432), date(2026, 12, 21), date(2026, 12, 25))).toBe(5_432);
    // 目安日当日と超過した週 → 残り全部
    expect(weekAllowance(signed(5_432), date(2026, 12, 28), date(2026, 12, 28))).toBe(5_432);
    expect(weekAllowance(signed(-1_000), date(2026, 12, 28), date(2026, 12, 25))).toBe(-1_000);
    // 負の残りの切り捨て：floor(-10,000 × 7 ÷ 21) = -3,334
    expect(weekAllowance(signed(-10_000), date(2026, 12, 7), date(2026, 12, 28))).toBe(-3_334);
  });

  it("性質：remaining ≧ 0 なら 0 ≦ 結果 ≦ remaining。各週で枠ちょうどを使えば週の枠の和がサイクル額と一致する", () => {
    const startBase = date(2026, 1, 1);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 1, max: 45 }),
        fc.integer({ min: 0, max: Yen.inputLimit }),
        (offset, len, cycleAmount) => {
          const cycleStart = PlainDate.addDays(startBase, offset).unwrap();
          const target = PlainDate.addDays(cycleStart, len).unwrap();

          const collectWeeks = (ws: PlainDate, remaining: number, acc: number): number => {
            if (ws >= target) return acc;
            const a = weekAllowance(signed(remaining), ws, target);
            expect(a).toBeGreaterThanOrEqual(0);
            expect(a).toBeLessThanOrEqual(remaining);
            const nextMonday = PlainDate.addDays(PlainDate.weekStart(ws), 7).unwrap();
            return collectWeeks(nextMonday, remaining - a, acc + a);
          };

          expect(collectWeeks(cycleStart, cycleAmount, 0)).toBe(cycleAmount);
        },
      ),
    );
  });

  it("性質：target ≦ weekStart のときは常に remainingAtWeekStart をそのまま返す", () => {
    const base = date(2026, 12, 7);
    fc.assert(
      fc.property(
        fc.integer({ min: -100_000_000, max: 100_000_000 }),
        fc.integer({ min: 0, max: 14 }),
        (remaining, diff) => {
          const target = PlainDate.addDays(base, -diff).unwrap();
          expect(weekAllowance(signed(remaining), base, target)).toBe(remaining);
        },
      ),
    );
  });
});
