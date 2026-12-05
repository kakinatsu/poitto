import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import { type CategoryId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { buildDashboard, type DashboardInput } from "./dashboard";
import { pace } from "./pace";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const lunch: CategoryId = Id.of<"Category">(2).unwrap();

const cycle = (opening: number, budget: number): OpenCycle => ({
  status: "open",
  id: Id.of<"Cycle">(1).unwrap(),
  startedAt: Instant.of(0).unwrap(),
  debitOpeningBalance: yen(opening),
  variableBudget: yen(budget),
  debitChangeCount: 0,
});

const input = (overrides: Partial<DashboardInput> = {}): DashboardInput => ({
  today: date(2026, 12, 7),
  cycle: cycle(50_000, 50_000),
  settlementTargetDate: date(2026, 12, 10),
  debitRecordedTotal: yen(30_000),
  externalRecordedTotal: yen(8_000),
  topUpTotal: yen(0),
  categories: [{ categoryId: lunch, budget: yen(10_000), spent: yen(8_000) }],
  dailyCap: null,
  ...overrides,
});

describe("buildDashboard（要件 §5.1・§6 平時ダッシュボード）", () => {
  it("例1：理論残高 20,000、昼ごはん枠の残り 2,000、実質あと使える額 12,000", () => {
    const v = buildDashboard(input());
    expect(v.debitTheoreticalBalance).toBe(20_000);
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: 2_000, over: false }]);
    expect(v.spendableRemaining).toBe(12_000);
    expect(v.externalTotal).toBe(8_000);
    expect(v.dailyCap).toBeNull();
    // 12/7 から 12/10 まで 3 日（今日は含めない）
    expect(v.pace).toEqual({ kind: "on_track", daysLeft: 3, perDay: 4_000 });
  });

  it("例2：途中補充と Suica 枠超過。外部払いの超過分を二重に引かない", () => {
    const v = buildDashboard(
      input({
        debitRecordedTotal: yen(48_000),
        externalRecordedTotal: yen(12_000),
        topUpTotal: yen(10_000),
        categories: [{ categoryId: lunch, budget: yen(10_000), spent: yen(12_000) }],
      }),
    );
    expect(v.debitTheoreticalBalance).toBe(12_000);
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: -2_000, over: true }]);
    expect(v.spendableRemaining).toBe(-10_000);
  });

  it("個別枠をちょうど使い切ったら、残り 0 で超過ではない", () => {
    const v = buildDashboard(
      input({ categories: [{ categoryId: lunch, budget: yen(10_000), spent: yen(10_000) }] }),
    );
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: 0, over: false }]);
  });

  it("1 日キャップ：今日の残り ＝ 上限 − 今日の合計、今週の残り ＝ 上限 × 7 − 今週の合計", () => {
    const v = buildDashboard(
      input({ dailyCap: { cap: yen(1_000), todaySpent: yen(1_200), weekSpent: yen(4_500) } }),
    );
    expect(v.dailyCap).toEqual({ todayRemaining: -200, weekRemaining: 2_500 });
  });

  it("外部払いが個別枠を超えても、実質あと使える額 ＝ 変動費枠 − デビット合計 − 外部払い合計", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 0, max: 100_000_000 }),
        (budget, debit, external, lunchBudget) => {
          const v = buildDashboard(
            input({
              cycle: cycle(50_000, budget),
              debitRecordedTotal: yen(debit),
              externalRecordedTotal: yen(external),
              categories: [{ categoryId: lunch, budget: yen(lunchBudget), spent: yen(external) }],
            }),
          );
          expect(v.spendableRemaining).toBe(budget - debit - external);
        },
      ),
    );
  });
});

describe("buildDashboard：サイクルの境目をまたぐ週（schema §4.2）", () => {
  it("今週の合計は前のサイクルの支出も含み、サイクルの合計とは独立に計算する", () => {
    const L = Yen.totalLimit;
    // 前のサイクルで同じ週に 1兆円 − 1 円を使い、新しいサイクルで今日 1 円を使った。
    // 週の合計はちょうど上限（1兆円）で、暦週の上限（要件 §6）の内側にある有効な入力
    const previousCycleInWeek = L - 1;
    const todayInNewCycle = 1;
    const v = buildDashboard(
      input({
        debitRecordedTotal: yen(1),
        externalRecordedTotal: yen(0),
        categories: [{ categoryId: lunch, budget: yen(10_000), spent: yen(1) }],
        dailyCap: {
          cap: yen(1_000),
          todaySpent: yen(todayInNewCycle),
          weekSpent: yen(previousCycleInWeek + todayInNewCycle),
        },
      }),
    );
    // サイクルの値は新しいサイクルの 1 円だけで決まる
    expect(v.spendableRemaining).toBe(49_999);
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: 9_999, over: false }]);
    // 今日・今週の残りは暦日の合計で決まる
    expect(v.dailyCap).toEqual({ todayRemaining: 999, weekRemaining: 7_000 - L });
  });
});

describe("buildDashboard：合計の上限（要件 §6）ちょうどの入力", () => {
  it("上限ちょうどの入力でも、計算は正しい値を返す", () => {
    const L = Yen.totalLimit;
    const v = buildDashboard(
      input({
        cycle: cycle(L, 0),
        debitRecordedTotal: yen(L),
        externalRecordedTotal: yen(L),
        topUpTotal: yen(L),
        categories: [{ categoryId: lunch, budget: yen(0), spent: yen(L) }],
        dailyCap: { cap: yen(L), todaySpent: yen(0), weekSpent: yen(0) },
      }),
    );
    expect(v.spendableRemaining).toBe(-2 * L);
    expect(v.debitTheoreticalBalance).toBe(L);
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: -L, over: true }]);
    expect(v.dailyCap).toEqual({ todayRemaining: L, weekRemaining: 7 * L });
  });
});

describe("pace（サイクル1日あたり目安額。要件 §6）", () => {
  const today = date(2026, 12, 7);

  it("floor(実質あと使える額 ÷ 残り日数)。負の額は −∞ の向きに切り捨てる", () => {
    expect(pace(Yen.of(10_000).unwrap(), today, date(2026, 12, 10))).toEqual({
      kind: "on_track",
      daysLeft: 3,
      perDay: 3_333,
    });
    expect(pace(Yen.of(-10_000).unwrap(), today, date(2026, 12, 10))).toEqual({
      kind: "on_track",
      daysLeft: 3,
      perDay: -3_334,
    });
  });

  it("目安日の当日と、過ぎた未精算日は、残り日数 1 として「精算時期です」", () => {
    expect(pace(Yen.of(5_000).unwrap(), today, today)).toEqual({
      kind: "settlement_due",
      perDay: 5_000,
    });
    expect(pace(Yen.of(5_000).unwrap(), today, date(2026, 12, 1))).toEqual({
      kind: "settlement_due",
      perDay: 5_000,
    });
  });

  it("目安額 × 残り日数 ≦ 実質あと使える額（実質あと使える額 ≧ 0 のとき）", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.integer({ min: 1, max: 60 }),
        (spendable, days) => {
          const p = pace(
            Yen.of(spendable).unwrap(),
            today,
            PlainDate.addDays(today, days).unwrap(),
          );
          expect(
            p.kind === "on_track" && p.perDay * p.daysLeft <= spendable && p.daysLeft === days,
          ).toBe(true);
        },
      ),
    );
  });
});
