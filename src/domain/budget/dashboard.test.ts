import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { PlainDate } from "../calendar/plain-date";
import { weekdaysBetween } from "../calendar/weekday";
import type { OpenCycle } from "../cycle/cycle";
import { type BudgetBoxId, type CycleId, Id } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import type { CycleBudgetBox } from "./budget-box";
import { type BoxUsage, buildDashboard, type DashboardInput } from "./dashboard";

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
  byDate: new Map(),
});
type Spent = readonly (readonly [PlainDate, number])[];
/** 発生日ごとの支出から、DB の集計と同じ形を作る */
const usageOf = (spent: Spent, today: PlainDate, weekStart: PlainDate): BoxUsage => {
  const sum = (match: (d: PlainDate) => boolean) =>
    spent.filter(([d]) => match(d)).reduce((total, [, n]) => total + n, 0);
  return {
    ...usage(
      sum(() => true),
      sum((d) => d === today),
      sum((d) => d >= weekStart),
    ),
    byDate: new Map(spent.map(([d]) => [d, yen(sum((other) => other === d))])),
  };
};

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
        [1, usageOf([[date(2027, 1, 5), 450]], date(2027, 1, 5), date(2027, 1, 4))],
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
          // 12/28〜1/4 の平日 5 日（元日を除く）
          carriedOver: 3_000,
          overflowToday: null,
        },
        {
          kind: "period",
          budgetBoxId: 2,
          cycleAmount: 38_000,
          // floor(28,000 × 7 ÷ 24)
          weekAllowance: 8_166,
          // 8,166 − floor(38,000 × 7 ÷ 31)
          weekAllowanceChange: -414,
          weekRemaining: 6_166,
          cycleRemaining: 26_000,
          overflowReceived: 0,
          // 今日の 1,000 円を戻した 27,000 ÷ 23 日
          dailyGuide: 1_173,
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
      carriedOver: 2_400,
      overflowToday: null,
    });
    // 週初めはサイクルの開始日（12/28 の週の月曜日）。日曜日 1/3 までの 7 日 ÷ 31 日
    expect(view.boxes[1]).toEqual({
      kind: "period",
      budgetBoxId: 2,
      cycleAmount: 38_000,
      weekAllowance: 8_580,
      weekAllowanceChange: 0,
      weekRemaining: 8_580,
      cycleRemaining: 38_000,
      overflowReceived: 0,
      // 38,000 ÷ 27 日
      dailyGuide: 1_407,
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

  const arbToday = fc.nat(40).map((n) => add(START, n));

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

describe("昼ごはんの超過を「それ以外」から引く（Issue #147 の計算例）", () => {
  // サイクル開始 2027-02-01（月）、精算目安日 2027-02-22、昼ごはん 600円/日、それ以外 21,000円
  const feb = (d: number) => date(2027, 2, d);
  const febLunch: CycleBudgetBox = { ...lunch, cycleAmount: yen(8_400) };
  const febOthers: CycleBudgetBox = {
    kind: "period",
    budgetBoxId: boxId(2),
    cycleAmount: yen(21_000),
  };
  const LUNCHES: Spent = [
    [feb(1), 450],
    [feb(3), 1_200],
    [feb(4), 900],
    [feb(5), 500],
    [feb(6), 300],
  ];
  const view = (
    today: PlainDate,
    lunches: Spent,
    others: Spent = [],
    boxes: readonly CycleBudgetBox[] = [febLunch, febOthers],
  ) => {
    const base = input(today, [], feb(1));
    const weekStart = PlainDate.later(PlainDate.weekStart(today), feb(1));
    return buildDashboard({
      ...base,
      cycle: { ...base.cycle, boxes },
      settlementTargetDate: feb(22),
      usage: new Map([
        [boxId(1), usageOf(lunches, today, weekStart)],
        [boxId(2), usageOf(others, today, weekStart)],
      ]),
    }).boxes;
  };
  const until = (today: PlainDate) => LUNCHES.filter(([d]) => d <= today);

  it.each([
    // 日、今日の残り、貯めた分、超過、サイクルの残り、今週の残り、1日の目安
    [1, 150, 0, 0, 21_000, 7_000, 1_000],
    [2, 600, 150, 0, 21_000, 7_000, 1_050],
    [3, 0, 150, 0, 21_000, 7_000, 1_105],
    [4, 0, 0, 150, 20_850, 6_850, 1_166],
    [5, 100, 0, 0, 20_850, 6_850, 1_226],
  ])("2/%i", (day, left, carriedOver, overflow, cycleRemaining, weekRemaining, dailyGuide) => {
    const [weekday, period] = view(feb(day), until(feb(day)));
    expect(weekday).toMatchObject({
      today: { kind: "weekday", remaining: left },
      carriedOver,
      overflowToday: overflow === 0 ? null : { budgetBoxId: 2, amount: overflow },
    });
    expect(period).toMatchObject({ cycleRemaining, weekRemaining, dailyGuide });
  });

  it("2/6（土）：貯めた 100円を使い、残りの 200円を「それ以外」から引く", () => {
    expect(view(feb(6), until(feb(5)))[0]).toMatchObject({
      today: { kind: "not_weekday" },
      carriedOver: 100,
      overflowToday: null,
    });
    const [weekday, period] = view(feb(6), LUNCHES);
    expect(weekday).toMatchObject({
      today: { kind: "not_weekday" },
      carriedOver: 0,
      overflowToday: { budgetBoxId: 2, amount: 200 },
    });
    expect(period).toMatchObject({ cycleRemaining: 20_650, overflowReceived: 350 });
  });

  it("前の週の超過は今週の枠を減らし、今週の超過は今週の残りを減らす", () => {
    // 前の週の超過 350円。(21,000 − 350) × 7 ÷ 14
    expect(view(feb(8), LUNCHES)[1]).toMatchObject({
      weekAllowance: 10_325,
      weekRemaining: 10_325,
    });
    expect(view(feb(8), [...LUNCHES, [feb(8), 1_000]])[1]).toMatchObject({
      weekAllowance: 10_325,
      weekRemaining: 9_925,
      overflowReceived: 750,
    });
  });

  it("1日の目安：残りがマイナスなら 0 円、目安日の前日は残り全部、当日からは null", () => {
    expect(view(feb(8), [], [[feb(7), 21_001]])[1]).toMatchObject({ dailyGuide: 0 });
    expect(view(feb(21), [])[1]).toMatchObject({ dailyGuide: 21_000 });
    expect(view(feb(22), [])[1]).toMatchObject({ dailyGuide: null });
  });

  it("引き先は最初の期間型の枠だけ。平日型が 2 つあれば超過を合わせて引く", () => {
    const secondPeriod: CycleBudgetBox = { ...febOthers, budgetBoxId: boxId(3) };
    const secondWeekday: CycleBudgetBox = { ...febLunch, budgetBoxId: boxId(1) };
    const boxes = view(
      feb(4),
      until(feb(4)),
      [],
      [febLunch, febOthers, secondPeriod, secondWeekday],
    );
    expect(boxes[1]).toMatchObject({ overflowReceived: 300, cycleRemaining: 20_700 });
    expect(boxes[2]).toMatchObject({ overflowReceived: 0, cycleRemaining: 21_000 });
  });

  it("期間型の枠が無ければ、引き先が無いので超過は null", () => {
    expect(view(feb(4), until(feb(4)), [], [febLunch])[0]).toMatchObject({ overflowToday: null });
  });

  const arbSpent = (days: number) =>
    fc.array(
      fc.tuple(
        fc.nat(days - 1).map((n) => add(feb(1), n)),
        fc.nat(3_000),
      ),
      { maxLength: 15 },
    );
  const arbCase = fc
    .integer({ min: 1, max: 21 })
    .chain((days) => fc.tuple(fc.constant(add(feb(1), days - 1)), arbSpent(days), arbSpent(days)));
  const split = (boxes: ReturnType<typeof view>) => {
    const [weekday, period] = boxes;
    if (weekday?.kind !== "weekday" || period?.kind !== "period") {
      throw new Error("平日型・期間型の順");
    }
    return { weekday, period };
  };

  it("目安日より前は、残りの合計が 変動費の枠 − 支出合計 と一致する（お金が消えたり増えたりしない）", () => {
    fc.assert(
      fc.property(arbCase, ([today, lunches, others]) => {
        const { weekday, period } = split(view(today, lunches, others));
        const futureLunch = 600 * weekdaysBetween({ from: add(today, 1), to: feb(21) });
        const left = weekday.today.kind === "weekday" ? weekday.today.remaining : 0;
        const spent = [...lunches, ...others].reduce((total, [, n]) => total + n, 0);
        expect(left + weekday.carriedOver + futureLunch + period.cycleRemaining).toBe(
          600 * weekdaysBetween({ from: feb(1), to: feb(21) }) + 21_000 - spent,
        );
      }),
    );
  });

  it("今日使った額では、1日の目安も今週の枠も変わらない", () => {
    fc.assert(
      fc.property(arbCase, fc.nat(5_000), fc.nat(5_000), ([today, lunches, others], a, b) => {
        const before = split(view(today, lunches, others)).period;
        const after = split(view(today, [...lunches, [today, a]], [...others, [today, b]])).period;
        expect(after.dailyGuide).toBe(before.dailyGuide);
        expect(after.weekAllowance).toBe(before.weekAllowance);
      }),
    );
  });

  it("「それ以外」の支出を増やしても、昼ごはんの値は変わらない", () => {
    fc.assert(
      fc.property(arbCase, ([today, lunches, others]) => {
        expect(view(today, lunches, others)[0]).toEqual(view(today, lunches)[0]);
      }),
    );
  });
});
