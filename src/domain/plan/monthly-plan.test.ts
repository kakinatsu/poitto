import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { BudgetBox } from "../budget/budget-box";
import { Instant } from "../calendar/instant";
import { IntervalMonths, Month, Year } from "../calendar/month";
import { DayOfMonth, OffsetDays } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { ConfirmedCostLine } from "../recurring-cost/cost-line";
import type { RecurringCostEntry } from "../recurring-cost/recurring-cost";
import { ReserveSchedule } from "../recurring-cost/reserve-schedule";
import {
  applyPlanBudgetBoxAmounts,
  computeMonthlyPlan,
  computePreviousPlanActual,
  type MonthlyPlanInput,
} from "./monthly-plan";

const date = (y: number, m: number, d: number) => PlainDate.of(y, m, d).unwrap();
const day = (n: number) => DayOfMonth.of(n).unwrap();
const offset = (n: number) => OffsetDays.of(n).unwrap();
const month = (n: number) => Month.of(n).unwrap();
const year = (n: number) => Year.of(n).unwrap();
const schedule = (n: number, m: number, y: number | null = null) =>
  ReserveSchedule.of({
    intervalMonths: IntervalMonths.of(n).unwrap(),
    renewalMonth: month(m),
    renewalYear: y === null ? null : year(y),
  }).unwrap();
const yen = (n: number) => Yen.input.nonNegative(n).unwrap();
const posYen = (n: number) => Yen.input.positive(n).unwrap();
const bounded = (n: number) => Yen.bounded(n).unwrap();
const signed = (n: number) => Yen.of(n).unwrap();
const text = (s: string) => NonEmptyText.of(s).unwrap();
const boxId = (n: number) => Id.of<"BudgetBox">(n).unwrap();
const costId = (n: number) => Id.of<"RecurringCost">(n).unwrap();
const archivedAt = Instant.of(1_700_000_000_000).unwrap();

const baseCosts = (): readonly RecurringCostEntry[] => [
  {
    id: costId(1),
    name: text("家賃"),
    costGroup: "living",
    chargeDay: day(27),
    kind: "fixed",
    amount: yen(133_000),
    archivedAt: null,
  },
  {
    id: costId(2),
    name: text("サブスク年払い"),
    costGroup: "subscription",
    chargeDay: day(10),
    kind: "annual_reserve",
    chargeAmount: posYen(60_000),
    schedule: schedule(12, 2),
    archivedAt: null,
  },
  {
    id: costId(3),
    name: text("電気代"),
    costGroup: "living",
    chargeDay: day(15),
    kind: "variable",
    referenceAmount: yen(12_000),
    archivedAt: null,
  },
];

const boxesWithOther = (otherCycleAmount: number, lunchDailyAmount = 600): readonly BudgetBox[] => [
  {
    id: boxId(1),
    kind: "weekday",
    name: text("昼ごはん"),
    dailyAmount: yen(lunchDailyAmount),
  },
  {
    id: boxId(2),
    kind: "period",
    name: text("それ以外"),
    cycleAmount: yen(otherCycleAmount),
  },
];

const baseInput = (overrides: Partial<MonthlyPlanInput> = {}): MonthlyPlanInput => ({
  today: date(2026, 12, 30),
  cycleStart: date(2026, 12, 28),
  payday: day(25),
  reminderOffsetDays: offset(3),
  salary: yen(250_000),
  recurringCosts: baseCosts(),
  budgetBoxes: boxesWithOther(38_000),
  ...overrides,
});

describe("computeMonthlyPlan（Issue #192 計算例 1〜6）", () => {
  it("例1：基本の計算（平日 20 日、余る額 50,000 円）", () => {
    const plan = computeMonthlyPlan(baseInput()).unwrap();

    expect(plan.period).toEqual({
      start: date(2027, 1, 28),
      end: date(2027, 2, 27),
      weekdays: 20,
    });
    expect(plan.salary).toBe(250_000);
    expect(plan.recurringCosts).toEqual({
      total: 150_000,
      includedCount: 3,
      unestimatedVariables: [],
      occasional: [],
    });
    expect(plan.budgetBoxes).toEqual([
      { kind: "weekday", budgetBoxId: boxId(1), dailyAmount: 600, cycleAmount: 12_000 },
      { kind: "period", budgetBoxId: boxId(2), cycleAmount: 38_000 },
    ]);
    expect(plan.budgetBoxTotal).toBe(50_000);
    expect(plan.surplus).toBe(50_000);
  });

  it("例2：それ以外を 30,000 円に減らすと余る額が 58,000 円になる", () => {
    const plan = computeMonthlyPlan(baseInput({ budgetBoxes: boxesWithOther(30_000) })).unwrap();

    expect(plan.recurringCosts.total).toBe(150_000);
    expect(plan.budgetBoxes).toEqual([
      { kind: "weekday", budgetBoxId: boxId(1), dailyAmount: 600, cycleAmount: 12_000 },
      { kind: "period", budgetBoxId: boxId(2), cycleAmount: 30_000 },
    ]);
    expect(plan.surplus).toBe(58_000);
  });

  it("例3：それ以外を 90,000 円に増やすと余る額が −2,000 円（不足）になる", () => {
    const plan = computeMonthlyPlan(baseInput({ budgetBoxes: boxesWithOther(90_000) })).unwrap();

    expect(plan.recurringCosts.total).toBe(150_000);
    expect(plan.budgetBoxTotal).toBe(102_000);
    expect(plan.surplus).toBe(-2_000);
  });

  it("例4：不定期 1 件（目安 8,000 円）を足しても合計に入れず別に示す", () => {
    const occasional: RecurringCostEntry = {
      id: costId(4),
      name: text("水道代"),
      costGroup: "living",
      chargeDay: day(20),
      kind: "occasional",
      referenceAmount: yen(8_000),
      archivedAt: null,
    };
    const occasionalWithoutRef: RecurringCostEntry = {
      id: costId(5),
      name: text("NHK"),
      costGroup: "other",
      chargeDay: day(25),
      kind: "occasional",
      referenceAmount: null,
      archivedAt: null,
    };
    const plan = computeMonthlyPlan(
      baseInput({ recurringCosts: [...baseCosts(), occasional, occasionalWithoutRef] }),
    ).unwrap();

    expect(plan.recurringCosts).toEqual({
      total: 150_000,
      includedCount: 3,
      unestimatedVariables: [],
      occasional: [
        { id: costId(4), name: text("水道代"), referenceAmount: yen(8_000) },
        { id: costId(5), name: text("NHK"), referenceAmount: null },
      ],
    });
    expect(plan.surplus).toBe(50_000);
  });

  it("例5：毎月変動の目安額をなしにすると 0 円で数え、項目名を示す", () => {
    const costs: readonly RecurringCostEntry[] = [
      ...baseCosts().slice(0, 2),
      {
        id: costId(3),
        name: text("ガス代"),
        costGroup: "living",
        chargeDay: day(15),
        kind: "variable",
        referenceAmount: null,
        archivedAt: null,
      },
    ];
    const plan = computeMonthlyPlan(baseInput({ recurringCosts: costs })).unwrap();

    expect(plan.recurringCosts).toEqual({
      total: 138_000,
      includedCount: 3,
      unestimatedVariables: [{ id: costId(3), name: text("ガス代") }],
      occasional: [],
    });
    expect(plan.surplus).toBe(62_000);
  });

  it("例6：今日が 2027-02-01（目安日を過ぎて未精算）なら期間 2/1〜2/27・平日 18 日", () => {
    const plan = computeMonthlyPlan(baseInput({ today: date(2027, 2, 1) })).unwrap();

    expect(plan.period).toEqual({
      start: date(2027, 2, 1),
      end: date(2027, 2, 27),
      weekdays: 18,
    });
    expect(plan.budgetBoxes).toEqual([
      { kind: "weekday", budgetBoxId: boxId(1), dailyAmount: 600, cycleAmount: 10_800 },
      { kind: "period", budgetBoxId: boxId(2), cycleAmount: 38_000 },
    ]);
    expect(plan.surplus).toBe(51_200);
  });
});

describe("computeMonthlyPlan（アーカイブ済み・境界・エラー）", () => {
  it("アーカイブ済みの定期支出（全パターン）は合計・件数・目安なし・不定期のいずれにも数えない", () => {
    const archivedCosts: readonly RecurringCostEntry[] = [
      {
        id: costId(10),
        name: text("旧家賃"),
        costGroup: "living",
        chargeDay: day(27),
        kind: "fixed",
        amount: yen(50_000),
        archivedAt,
      },
      {
        id: costId(11),
        name: text("旧年払い"),
        costGroup: "subscription",
        chargeDay: day(1),
        kind: "annual_reserve",
        chargeAmount: posYen(12_000),
        schedule: schedule(12, 4),
        archivedAt,
      },
      {
        id: costId(12),
        name: text("旧ガス代"),
        costGroup: "living",
        chargeDay: day(15),
        kind: "variable",
        referenceAmount: null,
        archivedAt,
      },
      {
        id: costId(13),
        name: text("旧水道代"),
        costGroup: "living",
        chargeDay: day(20),
        kind: "occasional",
        referenceAmount: yen(4_000),
        archivedAt,
      },
    ];
    const plan = computeMonthlyPlan(
      baseInput({ recurringCosts: [...baseCosts(), ...archivedCosts] }),
    ).unwrap();

    expect(plan.recurringCosts).toEqual({
      total: 150_000,
      includedCount: 3,
      unestimatedVariables: [],
      occasional: [],
    });
    expect(plan.surplus).toBe(50_000);
  });

  it("まとめ払い積立は ceil(1 回の額 ÷ N) で切り上げ、引き落とし月でも 1 回の額では数えない", () => {
    const plan = computeMonthlyPlan(
      baseInput({
        recurringCosts: [
          {
            id: costId(1),
            name: text("ドメイン"),
            costGroup: "subscription",
            chargeDay: day(10),
            kind: "annual_reserve",
            chargeAmount: posYen(10_000),
            schedule: schedule(12, 2),
            archivedAt: null,
          },
        ],
        budgetBoxes: [],
      }),
    ).unwrap();

    expect(plan.recurringCosts.total).toBe(834);
    expect(plan.surplus).toBe(250_000 - 834);
  });

  it("Issue #196 例4：例1 に 1回8,000円・2か月ごとの項目を足すと定期支出154,000円・余る額46,000円", () => {
    const biMonthly: RecurringCostEntry = {
      id: costId(4),
      name: text("定期配送"),
      costGroup: "living",
      chargeDay: day(20),
      kind: "annual_reserve",
      chargeAmount: posYen(8_000),
      schedule: schedule(2, 1),
      archivedAt: null,
    };
    const plan = computeMonthlyPlan(
      baseInput({ recurringCosts: [...baseCosts(), biMonthly] }),
    ).unwrap();

    expect(plan.recurringCosts.total).toBe(154_000);
    expect(plan.recurringCosts.includedCount).toBe(4);
    expect(plan.surplus).toBe(46_000);
  });

  it("精算目安日が暦の範囲（9999-12-31）を超えるときは CalendarOutOfRange", () => {
    expect(
      computeMonthlyPlan(
        baseInput({
          cycleStart: date(9999, 12, 26),
          today: date(9999, 12, 26),
        }),
      ),
    ).toEqual(Result.err({ type: "CalendarOutOfRange" }));

    expect(
      computeMonthlyPlan(
        baseInput({
          cycleStart: date(9999, 11, 26),
          today: date(9999, 11, 27),
        }),
      ),
    ).toEqual(Result.err({ type: "CalendarOutOfRange" }));
  });

  it("定期支出の合計または枠の合計が 1 兆円を超えると AboveTotalLimit", () => {
    const hugeCost: RecurringCostEntry = {
      id: costId(1),
      name: text("巨大"),
      costGroup: "other",
      chargeDay: day(1),
      kind: "fixed",
      amount: bounded(Yen.totalLimit),
      archivedAt: null,
    };
    const oneYenCost: RecurringCostEntry = {
      id: costId(2),
      name: text("1円"),
      costGroup: "other",
      chargeDay: day(1),
      kind: "fixed",
      amount: yen(1),
      archivedAt: null,
    };
    expect(
      computeMonthlyPlan(baseInput({ recurringCosts: [hugeCost, oneYenCost], budgetBoxes: [] })),
    ).toEqual(Result.err({ type: "AboveTotalLimit", scope: "plan" }));

    const hugeBoxes: readonly BudgetBox[] = [
      { id: boxId(1), kind: "period", name: text("A"), cycleAmount: bounded(Yen.totalLimit) },
      { id: boxId(2), kind: "period", name: text("B"), cycleAmount: yen(1) },
    ];
    expect(computeMonthlyPlan(baseInput({ recurringCosts: [], budgetBoxes: hugeBoxes }))).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "plan" }),
    );
  });

  it("性質：期間型の枠の額を増やした分だけ余る額が減る", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 10_000 }),
        (salaryAmount, baseOther, delta, lunchDaily) => {
          const before = computeMonthlyPlan(
            baseInput({
              salary: yen(salaryAmount),
              budgetBoxes: boxesWithOther(baseOther, lunchDaily),
            }),
          ).unwrap();
          const after = computeMonthlyPlan(
            baseInput({
              salary: yen(salaryAmount),
              budgetBoxes: boxesWithOther(baseOther + delta, lunchDaily),
            }),
          ).unwrap();

          expect(before.surplus - after.surplus).toBe(delta);
        },
      ),
    );
  });
});

describe("applyPlanBudgetBoxAmounts（枠の額の検証と反映）", () => {
  it("既存のすべての枠の額を差し替え、名前・型・並び順を保つ", () => {
    const current = boxesWithOther(38_000, 600);
    // 入力の順が逆でも、マスタの並び順を保つ
    const updated = applyPlanBudgetBoxAmounts(current, [
      { id: boxId(2), amount: yen(30_000) },
      { id: boxId(1), amount: yen(700) },
    ]).unwrap();

    expect(updated).toEqual([
      { id: boxId(1), kind: "weekday", name: text("昼ごはん"), dailyAmount: 700 },
      { id: boxId(2), kind: "period", name: text("それ以外"), cycleAmount: 30_000 },
    ]);
  });

  it("未知の ID・重複 ID・不足 ID を拒む", () => {
    const current = boxesWithOther(38_000, 600);
    expect(
      applyPlanBudgetBoxAmounts(current, [
        { id: boxId(1), amount: yen(600) },
        { id: boxId(99), amount: yen(38_000) },
      ]),
    ).toEqual(Result.err({ type: "UnknownBudgetBoxId", id: boxId(99) }));

    expect(
      applyPlanBudgetBoxAmounts(current, [
        { id: boxId(1), amount: yen(600) },
        { id: boxId(1), amount: yen(700) },
      ]),
    ).toEqual(Result.err({ type: "BudgetBoxIdDuplicated", id: boxId(1) }));

    expect(applyPlanBudgetBoxAmounts(current, [{ id: boxId(1), amount: yen(600) }])).toEqual(
      Result.err({ type: "BudgetBoxMissing", id: boxId(2) }),
    );
  });
});

describe("computePreviousPlanActual（前回の実績）", () => {
  it("臨時固定費を除き、発生した不定期を含め、貯金から出した額を除いて記録漏れを足す", () => {
    const lines: readonly ConfirmedCostLine[] = [
      {
        state: "confirmed",
        source: { id: costId(1), kind: "fixed", costGroup: "living", chargeDay: day(27) },
        name: text("家賃"),
        amount: yen(133_000),
        edited: false,
      },
      {
        state: "confirmed",
        source: {
          id: costId(2),
          kind: "annual_reserve",
          costGroup: "subscription",
          chargeDay: day(10),
          chargeAmount: posYen(60_000),
          schedule: schedule(12, 2),
        },
        name: text("年払い"),
        amount: yen(5_000),
        edited: false,
      },
      {
        state: "confirmed",
        source: { id: costId(3), kind: "occasional", costGroup: "living", chargeDay: day(20) },
        name: text("水道代"),
        amount: yen(8_000),
        edited: true,
      },
      {
        state: "confirmed",
        source: "adhoc",
        name: text("引っ越し費用"),
        amount: yen(50_000),
        edited: true,
      },
    ];

    const actual = computePreviousPlanActual({
      startedOn: date(2026, 11, 28),
      completedOn: date(2026, 12, 28),
      salary: yen(248_000),
      costLines: lines,
      expenseTotal: yen(50_000),
      fromSavingsTotal: yen(5_000),
      unrecordedAmount: signed(2_200),
    }).unwrap();

    expect(actual).toEqual({
      startedOn: date(2026, 11, 28),
      completedOn: date(2026, 12, 28),
      salary: 248_000,
      recurringCostTotal: 146_000,
      variableTotal: 47_200,
    });
  });

  it("記録漏れがマイナスのときも正しく足し引きする", () => {
    const actual = computePreviousPlanActual({
      startedOn: date(2026, 11, 28),
      completedOn: date(2026, 12, 28),
      salary: yen(250_000),
      costLines: [],
      expenseTotal: yen(30_000),
      fromSavingsTotal: yen(0),
      unrecordedAmount: signed(-1_500),
    }).unwrap();

    expect(actual.recurringCostTotal).toBe(0);
    expect(actual.variableTotal).toBe(28_500);
  });

  it("定期支出の合計が上限を超えたとき・変動費実績が安全な整数を超えたときは失敗する", () => {
    const hugeLines: readonly ConfirmedCostLine[] = [
      {
        state: "confirmed",
        source: { id: costId(1), kind: "fixed", costGroup: "other", chargeDay: day(1) },
        name: text("A"),
        amount: bounded(Yen.totalLimit),
        edited: false,
      },
      {
        state: "confirmed",
        source: { id: costId(2), kind: "fixed", costGroup: "other", chargeDay: day(1) },
        name: text("B"),
        amount: yen(1),
        edited: false,
      },
    ];
    expect(
      computePreviousPlanActual({
        startedOn: date(2026, 11, 28),
        completedOn: date(2026, 12, 28),
        salary: yen(250_000),
        costLines: hugeLines,
        expenseTotal: yen(0),
        fromSavingsTotal: yen(0),
        unrecordedAmount: signed(0),
      }),
    ).toEqual(Result.err({ type: "PreviousActualOutOfRange" }));

    expect(
      computePreviousPlanActual({
        startedOn: date(2026, 11, 28),
        completedOn: date(2026, 12, 28),
        salary: yen(250_000),
        costLines: [],
        expenseTotal: yen(1),
        fromSavingsTotal: yen(0),
        unrecordedAmount: signed(Number.MAX_SAFE_INTEGER),
      }),
    ).toEqual(Result.err({ type: "PreviousActualOutOfRange" }));
  });
});
