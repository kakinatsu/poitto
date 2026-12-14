import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import { isWeekday } from "../calendar/weekday";
import type { OpenCycle } from "../cycle/net-cycle";
import { type BudgetBoxId, Id } from "../ids";
import { type BoundedYen, type SignedBoundedYen, Yen } from "../money/yen";
import { type BoxUsage, buildDashboard, type DashboardInput } from "./box-dashboard";
import type { CycleBudgetBox } from "./budget-box";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const signed = (n: number): SignedBoundedYen => Yen.signedBounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const boxId = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();

const lunchId = boxId(1);
const otherId = boxId(2);

const lunchBox: CycleBudgetBox = {
  kind: "weekday",
  budgetBoxId: lunchId,
  dailyAmount: yen(600),
  cycleAmount: yen(12_600),
};
const otherBox: CycleBudgetBox = {
  kind: "period",
  budgetBoxId: otherId,
  cycleAmount: yen(38_000),
};

const makeCycle = (boxes: readonly CycleBudgetBox[] = [lunchBox, otherBox]): OpenCycle => ({
  status: "open",
  id: Id.of<"Cycle">(1).unwrap(),
  startedAt: Instant.of(0).unwrap(),
  openingNetBalance: signed(0),
  boxes,
  expenseChangeCount: 0,
});

const usageOf = (
  cycleTotal: number,
  todayTotal: number,
  sinceWeekStartTotal: number,
): BoxUsage => ({
  cycleTotal: yen(cycleTotal),
  todayTotal: yen(todayTotal),
  sinceWeekStartTotal: yen(sinceWeekStartTotal),
});

const makeInput = (overrides: Partial<DashboardInput> = {}): DashboardInput => ({
  today: date(2026, 12, 7), // 月曜日
  cycle: makeCycle(),
  cycleStart: date(2026, 11, 28),
  settlementTargetDate: date(2026, 12, 28), // 残り 21 日
  usage: new Map([
    [lunchId, usageOf(3_600, 450, 450)],
    [otherId, usageOf(17_000, 1_000, 2_000)],
  ]),
  ...overrides,
});

describe("buildDashboard（要件 §5.1・§6、domain-design §3.6・§4.4）", () => {
  it("例：平日型（昼ごはん 600 − 450 ＝ 150円）と期間型（今週の枠・残り）", () => {
    const view = buildDashboard(makeInput());
    expect(view.settlementDue).toBe(false);
    expect(view.boxes).toEqual([
      {
        kind: "weekday",
        budgetBoxId: lunchId,
        dailyAmount: 600,
        cycleAmount: 12_600,
        today: { kind: "weekday", remaining: 150 },
        cycleRemaining: 9_000,
      },
      {
        kind: "period",
        budgetBoxId: otherId,
        cycleAmount: 38_000,
        // 週初め残り = 38,000 − (17,000 − 2,000) = 23,000。残り 21 日・今週 7 日 → floor(23,000 × 7 ÷ 21) = 7,666
        weekAllowance: 7_666,
        weekRemaining: 5_666,
        cycleRemaining: 21_000,
      },
    ]);
  });

  it("usage が無い枠は 0 円扱い、cycle.boxes の順を保つ", () => {
    const view = buildDashboard(
      makeInput({
        cycle: makeCycle([otherBox, lunchBox]),
        usage: new Map(),
      }),
    );
    expect(view.boxes.map((b) => b.budgetBoxId)).toEqual([otherId, lunchId]);
    expect(view.boxes[0]).toEqual({
      kind: "period",
      budgetBoxId: otherId,
      cycleAmount: 38_000,
      weekAllowance: 12_666,
      weekRemaining: 12_666,
      cycleRemaining: 38_000,
    });
    expect(view.boxes[1]).toEqual({
      kind: "weekday",
      budgetBoxId: lunchId,
      dailyAmount: 600,
      cycleAmount: 12_600,
      today: { kind: "weekday", remaining: 600 },
      cycleRemaining: 12_600,
    });
  });

  it("サイクルの開始日が今週の途中（水曜）なら、週初めはサイクル開始日になる", () => {
    const view = buildDashboard(
      makeInput({
        today: date(2026, 12, 10), // 木曜
        cycleStart: date(2026, 12, 9), // 水曜（今週 5 日、残り 19 日）
        settlementTargetDate: date(2026, 12, 28),
        usage: new Map([[otherId, usageOf(2_000, 500, 2_000)]]),
      }),
    );
    expect(view.boxes[1]).toEqual({
      kind: "period",
      budgetBoxId: otherId,
      cycleAmount: 38_000,
      // weekStart が 12/9 なので、残り 38,000 × 5 ÷ 19 = 10,000
      weekAllowance: 10_000,
      weekRemaining: 8_000,
      cycleRemaining: 36_000,
    });
  });

  it("精算時期：目安日の前日は false、当日と超過日は true", () => {
    expect(buildDashboard(makeInput({ today: date(2026, 12, 27) })).settlementDue).toBe(false);
    expect(buildDashboard(makeInput({ today: date(2026, 12, 28) })).settlementDue).toBe(true);
    expect(buildDashboard(makeInput({ today: date(2026, 12, 29) })).settlementDue).toBe(true);
  });

  it("性質：ある枠の支出を増やしても、ほかの枠の値が変わらない", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 50_000 }),
        fc.integer({ min: 0, max: 50_000 }),
        fc.integer({ min: 0, max: 50_000 }),
        (extraCycle, extraToday, extraWeek) => {
          const base = buildDashboard(makeInput());
          const changed = buildDashboard(
            makeInput({
              usage: new Map([
                [lunchId, usageOf(3_600 + extraCycle, 450 + extraToday, 450 + extraWeek)],
                [otherId, usageOf(17_000, 1_000, 2_000)],
              ]),
            }),
          );
          expect(changed.boxes[1]).toEqual(base.boxes[1]);
        },
      ),
    );
  });

  it("性質：平日でない日（土日・祝日）は平日型の今日が not_weekday になる", () => {
    const start2026 = date(2026, 1, 1);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 720 }), (offset) => {
        const d = PlainDate.addDays(start2026, offset).unwrap();
        const v = buildDashboard(
          makeInput({
            today: d,
            cycleStart: date(2025, 12, 25),
            settlementTargetDate: date(2028, 1, 28),
          }),
        );
        const first = v.boxes[0];
        if (first?.kind !== "weekday") throw new Error("Expected weekday box");
        expect(first.today.kind).toBe(isWeekday(d) ? "weekday" : "not_weekday");
      }),
    );
  });

  it("性質：今週使った額を変えても今週の枠は変わらず、今週・サイクルの残りだけがその分減る", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000 }), (delta) => {
        const base = buildDashboard(makeInput());
        const updated = buildDashboard(
          makeInput({
            usage: new Map([
              [lunchId, usageOf(3_600, 450, 450)],
              [otherId, usageOf(17_000 + delta, 1_000 + delta, 2_000 + delta)],
            ]),
          }),
        );
        const bPeriod = base.boxes[1];
        const uPeriod = updated.boxes[1];
        if (bPeriod?.kind !== "period" || uPeriod?.kind !== "period") {
          throw new Error("Expected period box");
        }
        expect(uPeriod.weekAllowance).toBe(bPeriod.weekAllowance);
        expect(uPeriod.weekRemaining).toBe(bPeriod.weekRemaining - delta);
        expect(uPeriod.cycleRemaining).toBe(bPeriod.cycleRemaining - delta);
      }),
    );
  });
});
