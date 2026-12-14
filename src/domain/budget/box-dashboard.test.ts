import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import type { OpenCycle } from "../cycle/open-cycle";
import { type BudgetBoxId, type CycleId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { type BoxUsage, buildDashboard, type DashboardInput } from "./box-dashboard";
import type { CycleBudgetBox } from "./budget-box";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const add = (d: PlainDate, n: number) => PlainDate.addDays(d, n).unwrap();
const boxId = (n: number): BudgetBoxId => Id.of<"BudgetBox">(n).unwrap();
const cycleId: CycleId = Id.of<"Cycle">(1).unwrap();

const lunch: CycleBudgetBox = {
  kind: "weekday",
  budgetBoxId: boxId(1),
  dailyAmount: yen(600),
  cycleAmount: yen(12_600),
};
const others: CycleBudgetBox = { kind: "period", budgetBoxId: boxId(2), cycleAmount: yen(38_000) };
const usage = (cycleTotal: number, todayTotal: number, sinceWeekStartTotal: number): BoxUsage => ({
  cycleTotal: yen(cycleTotal),
  todayTotal: yen(todayTotal),
  sinceWeekStartTotal: yen(sinceWeekStartTotal),
});

const START = date(2026, 12, 28); // 月曜日
const TARGET = date(2027, 1, 28);
const input = (
  today: PlainDate,
  entries: readonly [number, BoxUsage][],
  cycleStart = START,
): DashboardInput => {
  const cycle: OpenCycle = {
    status: "open",
    id: cycleId,
    startedAt: Instant.of(0).unwrap(),
    openingNetBalance: Yen.signedBounded(0).unwrap(),
    boxes: [lunch, others],
    expenseChangeCount: 0,
  };
  return {
    today,
    cycle,
    cycleStart,
    settlementTargetDate: TARGET,
    usage: new Map(entries.map(([n, u]) => [boxId(n), u])),
  };
};

describe("buildDashboard（要件 §5.1・§6、domain-design §3.6）", () => {
  it("例：平日に昼ごはん 450 円を記録すると、今日の残りは 150 円", () => {
    // 2027-01-05（火）。週初めは 1/4（月）、目安日 1/28 まで 24 日。週初めより前に それ以外 で 10,000 円使った
    const view = buildDashboard(
      input(date(2027, 1, 5), [
        [1, usage(3_000, 450, 1_050)],
        [2, usage(12_000, 1_000, 2_000)],
      ]),
    );
    expect(view).toEqual({
      boxes: [
        {
          kind: "weekday",
          budgetBoxId: 1,
          dailyAmount: 600,
          cycleAmount: 12_600,
          today: { kind: "weekday", remaining: 150 },
          cycleRemaining: 9_600,
        },
        {
          kind: "period",
          budgetBoxId: 2,
          cycleAmount: 38_000,
          // floor(28,000 × 7 ÷ 24)
          weekAllowance: 8_166,
          weekRemaining: 6_166,
          cycleRemaining: 26_000,
        },
      ],
      settlementDue: false,
    });
  });

  it("平日でない日は、平日型の今日が not_weekday になる。支出が無い枠は 0 円として扱う", () => {
    const view = buildDashboard(input(date(2027, 1, 1), []));
    expect(view.boxes[0]).toEqual({
      kind: "weekday",
      budgetBoxId: 1,
      dailyAmount: 600,
      cycleAmount: 12_600,
      today: { kind: "not_weekday" },
      cycleRemaining: 12_600,
    });
    // 週初めはサイクルの開始日（12/28 の週の月曜日）。日曜日 1/3 までの 7 日 ÷ 31 日
    expect(view.boxes[1]).toEqual({
      kind: "period",
      budgetBoxId: 2,
      cycleAmount: 38_000,
      weekAllowance: 8_580,
      weekRemaining: 8_580,
      cycleRemaining: 38_000,
    });
  });

  it("サイクルの開始日が今週の途中なら、週初めは開始日", () => {
    const start = date(2026, 12, 30); // 水曜日
    const view = buildDashboard(input(date(2026, 12, 31), [], start));
    // 12/30〜1/3 の 5 日 ÷ 12/30〜1/27 の 29 日
    expect(view.boxes[1]).toMatchObject({ weekAllowance: Math.floor((38_000 * 5) / 29) });
  });

  it("目安日の当日か、過ぎたら精算時期", () => {
    expect(buildDashboard(input(add(TARGET, -1), [])).settlementDue).toBe(false);
    expect(buildDashboard(input(TARGET, [])).settlementDue).toBe(true);
    expect(buildDashboard(input(add(TARGET, 3), [])).settlementDue).toBe(true);
  });

  const arbUsage = fc
    .tuple(fc.nat(100_000), fc.nat(100_000), fc.nat(100_000))
    .map(([a, b, c]) => usage(a + b + c, b, b + c));
  const arbToday = fc.nat(40).map((n) => add(START, n));

  it("ある枠の支出を増やしても、ほかの枠の値が変わらない", () => {
    fc.assert(
      fc.property(arbToday, arbUsage, arbUsage, arbUsage, (today, a, b, c) => {
        const before = buildDashboard(
          input(today, [
            [1, a],
            [2, b],
          ]),
        );
        const after = buildDashboard(
          input(today, [
            [1, c],
            [2, b],
          ]),
        );
        expect(after.boxes[1]).toEqual(before.boxes[1]);
        const after2 = buildDashboard(
          input(today, [
            [1, a],
            [2, c],
          ]),
        );
        expect(after2.boxes[0]).toEqual(before.boxes[0]);
      }),
    );
  });

  it("今週に使った額では、今週の枠は変わらない（週初めより前の支出だけで決まる）", () => {
    fc.assert(
      fc.property(
        arbToday,
        fc.nat(50_000),
        fc.nat(50_000),
        fc.nat(50_000),
        (today, before, week1, week2) => {
          const view = (week: number) =>
            buildDashboard(input(today, [[2, usage(before + week, 0, week)]])).boxes[1];
          const a = view(week1);
          const b = view(week2);
          if (a?.kind !== "period" || b?.kind !== "period") {
            throw new Error("期間型の枠");
          }
          expect(a.weekAllowance).toBe(b.weekAllowance);
          expect(a.weekRemaining - b.weekRemaining).toBe(week2 - week1);
        },
      ),
    );
  });
});
