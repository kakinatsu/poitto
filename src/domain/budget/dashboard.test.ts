import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/cycle";
import { type CategoryId, Id } from "../ids";
import { type NonNegativeYen, Yen } from "../money/yen";
import { buildDashboard, type DashboardInput, type DashboardView } from "./dashboard";
import { pace } from "./pace";

const yen = (n: number): NonNegativeYen => Yen.nonNegative(n).unwrap();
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

/** 失敗しない入力の値。失敗の例は「安全な整数の範囲」の describe で確かめる */
const dashboard = (i: DashboardInput): DashboardView => buildDashboard(i).unwrap();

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
    const v = dashboard(input());
    expect(v.debitTheoreticalBalance).toBe(20_000);
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: 2_000, over: false }]);
    expect(v.spendableRemaining).toBe(12_000);
    expect(v.externalTotal).toBe(8_000);
    expect(v.dailyCap).toBeNull();
    // 12/7 から 12/10 まで 3 日（今日は含めない）
    expect(v.pace).toEqual({ kind: "on_track", daysLeft: 3, perDay: 4_000 });
  });

  it("例2：途中補充と Suica 枠超過。外部払いの超過分を二重に引かない", () => {
    const v = dashboard(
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
    const v = dashboard(
      input({ categories: [{ categoryId: lunch, budget: yen(10_000), spent: yen(10_000) }] }),
    );
    expect(v.categoryRemaining).toEqual([{ categoryId: 2, remaining: 0, over: false }]);
  });

  it("1 日キャップ：今日の残り ＝ 上限 − 今日の合計、今週の残り ＝ 上限 × 7 − 今週の合計", () => {
    const v = dashboard(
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
          const v = dashboard(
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

describe("buildDashboard の安全な整数の範囲（途中の値が範囲を超えたら失敗する）", () => {
  const MAX = Number.MAX_SAFE_INTEGER;
  const outOfSafeRange = (operation: "add" | "sub") =>
    Result.err({ type: "OutOfSafeRange", operation });

  it("デビット払い ＋ 外部払いの入力合計が上限を超える", () => {
    expect(
      buildDashboard(input({ debitRecordedTotal: yen(MAX), externalRecordedTotal: yen(1) })),
    ).toEqual(outOfSafeRange("add"));
  });

  it("実質あと使える額は、下限ちょうど（−上限）なら成功する", () => {
    expect(
      buildDashboard(
        input({ cycle: cycle(0, 0), debitRecordedTotal: yen(MAX), externalRecordedTotal: yen(0) }),
      ),
    ).toEqual(Result.ok(expect.objectContaining({ spendableRemaining: -MAX })));
  });

  it("デビット開始残高 ＋ 途中補充額合計が上限を超える", () => {
    expect(buildDashboard(input({ cycle: cycle(MAX, 0), topUpTotal: yen(1) }))).toEqual(
      outOfSafeRange("add"),
    );
  });

  it("1 日上限 × 7 が上限を超える。ちょうど上限なら成功する", () => {
    const cap = Math.floor(MAX / 7);
    const at = (c: number) =>
      buildDashboard(input({ dailyCap: { cap: yen(c), todaySpent: yen(0), weekSpent: yen(0) } }));
    expect(at(cap + 1)).toEqual(outOfSafeRange("add"));
    expect(at(cap).map((v) => v.dailyCap?.weekRemaining)).toEqual(Result.ok(cap * 7));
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
