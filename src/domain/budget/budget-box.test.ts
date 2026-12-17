import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { weekdaysBetween } from "../calendar/weekday";
import { type BudgetBoxId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  type BudgetBox,
  type BudgetBoxInput,
  buildCycleBudgetBoxes,
  type CycleBudgetBox,
  cycleBudgetBox,
  planBudgetBoxUpdate,
  variableBudget,
} from "./budget-box";

const L = Yen.totalLimit;
const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const id = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const lunch = (daily: number): BudgetBox => ({
  kind: "weekday",
  id: id(1),
  name: text("昼ごはん"),
  dailyAmount: yen(daily),
});
const others = (amount: number): BudgetBox => ({
  kind: "period",
  id: id(2),
  name: text("それ以外"),
  cycleAmount: yen(amount),
});
const input = (n: number, name: string, amount: number): BudgetBoxInput => ({
  id: id(n),
  name: text(name),
  amount: yen(amount),
});

describe("cycleBudgetBox（要件 §6 予算の枠のサイクルの額）", () => {
  it("例：平日型は 1日の目安額 × 開始日〜目安日の前日の平日数（600 円 × 21 日 = 12,600 円）", () => {
    // 2026-12-28〜2027-01-27 の平日は 21 日（元日と成人の日を除く）
    expect(cycleBudgetBox(lunch(600), date(2026, 12, 28), date(2027, 1, 28))).toEqual(
      Result.ok({ kind: "weekday", budgetBoxId: id(1), dailyAmount: 600, cycleAmount: 12_600 }),
    );
  });

  it("例：期間型はマスタの額のまま", () => {
    expect(cycleBudgetBox(others(38_000), date(2026, 12, 28), date(2027, 1, 28))).toEqual(
      Result.ok({ kind: "period", budgetBoxId: id(2), cycleAmount: 38_000 }),
    );
  });

  it("平日型の cycleAmount は dailyAmount × 平日数。期間型は日付によらない", () => {
    const base = date(2026, 1, 1);
    fc.assert(
      fc.property(
        fc.nat(800),
        fc.nat(60),
        fc.integer({ min: 0, max: Yen.inputLimit }),
        (s, n, daily) => {
          const start = PlainDate.addDays(base, s).unwrap();
          const target = PlainDate.addDays(start, n).unwrap();
          const weekdays = weekdaysBetween({
            from: start,
            to: PlainDate.addDays(target, -1).unwrap(),
          });
          const weekday = cycleBudgetBox(lunch(daily), start, target).unwrap();
          expect(weekday).toEqual({
            kind: "weekday",
            budgetBoxId: id(1),
            dailyAmount: daily,
            cycleAmount: daily * weekdays,
          });
          expect(cycleBudgetBox(others(daily), start, target).unwrap()).toEqual({
            kind: "period",
            budgetBoxId: id(2),
            cycleAmount: daily,
          });
        },
      ),
    );
  });

  it("平日型の額が上限（1兆円）を超えたら失敗する", () => {
    // 2026-12-14（月）〜12-15（火）の 2 日
    expect(cycleBudgetBox(lunch(L / 2), date(2026, 12, 14), date(2026, 12, 16))).toEqual(
      Result.ok({ kind: "weekday", budgetBoxId: id(1), dailyAmount: L / 2, cycleAmount: L }),
    );
    expect(cycleBudgetBox(lunch(L), date(2026, 12, 14), date(2026, 12, 16))).toEqual(
      Result.err({ type: "AboveTotalLimit" }),
    );
  });
});

describe("variableBudget / buildCycleBudgetBoxes（変動費の枠：枠のサイクルの額の合計）", () => {
  const box = (amount: number): CycleBudgetBox => ({
    kind: "period",
    budgetBoxId: id(2),
    cycleAmount: yen(amount),
  });
  it("合計を返し、上限を超えたら失敗する", () => {
    expect(variableBudget([box(12_000), box(38_000)])).toEqual(Result.ok(50_000));
    expect(variableBudget([])).toEqual(Result.ok(0));
    expect(variableBudget([box(L), box(1)])).toEqual(Result.err({ type: "AboveTotalLimit" }));
  });

  it("buildCycleBudgetBoxes は、各枠と合計をまとめて求める。片方の枠や合計が上限を超えたら失敗する", () => {
    expect(
      buildCycleBudgetBoxes([lunch(600), others(38_000)], date(2026, 12, 28), date(2027, 1, 28)),
    ).toEqual(
      Result.ok({
        boxes: [
          { kind: "weekday", budgetBoxId: 1, dailyAmount: 600, cycleAmount: 12_600 },
          { kind: "period", budgetBoxId: 2, cycleAmount: 38_000 },
        ],
        total: 50_600,
      }),
    );
    expect(
      buildCycleBudgetBoxes([lunch(L), others(0)], date(2026, 12, 14), date(2026, 12, 16)),
    ).toEqual(Result.err({ type: "AboveTotalLimit" }));
    expect(
      buildCycleBudgetBoxes([lunch(1), others(L)], date(2026, 12, 14), date(2026, 12, 16)),
    ).toEqual(Result.err({ type: "AboveTotalLimit" }));
  });
});

describe("planBudgetBoxUpdate（domain-design §7.1）", () => {
  const current = [lunch(600), others(38_000)];

  it("既存の枠の更新と名前の入れ替えを受け付ける", () => {
    expect(planBudgetBoxUpdate(current, [input(1, "昼", 700), input(2, "自由費", 40_000)])).toEqual(
      Result.ok([input(1, "昼", 700), input(2, "自由費", 40_000)]),
    );
    expect(
      planBudgetBoxUpdate(current, [
        input(1, "それ以外", 600),
        input(2, "昼ごはん", 38_000),
      ]).isOk(),
    ).toBe(true);
  });

  it("知らない ID、ID の重複、枠の送り忘れ、名前の重複を拒む", () => {
    expect(
      planBudgetBoxUpdate(current, [
        input(1, "昼ごはん", 600),
        input(2, "それ以外", 38_000),
        input(9, "追加", 100),
      ]),
    ).toEqual(Result.err({ type: "UnknownBudgetBoxId", id: 9 }));
    expect(
      planBudgetBoxUpdate(current, [input(1, "昼ごはん", 600), input(1, "別名", 700)]),
    ).toEqual(Result.err({ type: "BudgetBoxIdDuplicated", id: 1 }));
    expect(planBudgetBoxUpdate(current, [input(1, "昼ごはん", 600)])).toEqual(
      Result.err({ type: "BudgetBoxMissing", id: 2 }),
    );
    expect(
      planBudgetBoxUpdate(current, [input(1, "同じ名前", 600), input(2, "同じ名前", 38_000)]),
    ).toEqual(Result.err({ type: "BudgetBoxNameDuplicated", name: "同じ名前" }));
  });
});
