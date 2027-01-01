import { Result } from "better-result";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DateRange } from "../calendar/date-range";
import { IntervalMonths, Month, PlainMonth, Year } from "../calendar/month";
import { DayOfMonth, dayIn } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { Id, type RecurringCostId } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  annualReserveBalance,
  chargedCostTotal,
  pendingCostTotal,
  type ReserveHistory,
  recentCharges,
  unreflectedCostTotal,
} from "./charged-cost";
import type { ConfirmedCostLine, CostLine } from "./cost-line";
import { ReserveSchedule } from "./reserve-schedule";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const bounded = (n: number) => Yen.bounded(n).unwrap();
const name = NonEmptyText.of("項目").unwrap();
const costId = (n: number): RecurringCostId => Id.of<"RecurringCost">(n).unwrap();
const schedule = (n: number, m: number, y: number | null = null): ReserveSchedule =>
  ReserveSchedule.of({
    intervalMonths: IntervalMonths.of(n).unwrap(),
    renewalMonth: Month.of(m).unwrap(),
    renewalYear: y === null ? null : Year.of(y).unwrap(),
  }).unwrap();

const monthly = (
  id: number,
  chargeDay: number,
  amount: number,
  kind: "fixed" | "variable" | "occasional" = "fixed",
): ConfirmedCostLine => ({
  state: "confirmed",
  source: {
    id: costId(id),
    kind,
    costGroup: "living",
    chargeDay: DayOfMonth.of(chargeDay).unwrap(),
  },
  name,
  amount: bounded(amount),
  edited: false,
});

const annual = (
  id: number,
  renewal: {
    readonly year?: number | null;
    readonly month: number;
    readonly day: number;
    readonly intervalMonths?: number;
  },
  chargeAmount: number,
  installment: number,
): ConfirmedCostLine => ({
  state: "confirmed",
  source: {
    id: costId(id),
    kind: "annual_reserve",
    costGroup: "subscription",
    chargeDay: DayOfMonth.of(renewal.day).unwrap(),
    chargeAmount: Yen.input.positive(chargeAmount).unwrap(),
    schedule: schedule(renewal.intervalMonths ?? 12, renewal.month, renewal.year ?? null),
  },
  name,
  amount: bounded(installment),
  edited: false,
});

const adhoc = (amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  source: "adhoc",
  name,
  amount: bounded(amount),
  edited: true,
});

const range = (from: PlainDate, to: PlainDate): DateRange => ({ from, to });
const aboveLimit = Result.err({ type: "AboveTotalLimit" });

const BASE = date(2020, 1, 1);
const arbDate = fc.integer({ min: 0, max: 3650 }).map((n) => PlainDate.addDays(BASE, n).unwrap());
const arbKind = fc.constantFrom<"fixed" | "variable" | "occasional">(
  "fixed",
  "variable",
  "occasional",
);
const arbAmount = fc.integer({ min: 0, max: 1_000_000 });
const arbMonthly = fc
  .tuple(fc.integer({ min: 1, max: 5 }), fc.integer({ min: 1, max: 31 }), arbAmount, arbKind)
  .map(([id, day, amount, kind]) => monthly(id, day, amount, kind));
const arbAnnual = fc
  .tuple(
    fc.integer({ min: 2, max: 60 }),
    fc.integer({ min: 2020, max: 2030 }),
    fc.integer({ min: 1, max: 12 }),
    fc.integer({ min: 1, max: 31 }),
    fc.integer({ min: 1, max: 1_000_000 }),
  )
  .map(([n, year, month, day, amount]) =>
    annual(9, { intervalMonths: n, year, month, day }, amount, Math.ceil(amount / n)),
  );
const arbLines = fc.array(fc.oneof(arbMonthly, arbAnnual), { maxLength: 6 });

describe("chargedCostTotal（期間中に引き落とされた定期支出。要件 §6）", () => {
  it("例：11/29〜12/28 で、12/27 の家賃と 12/26 のサブスクと臨時固定費を数える", () => {
    const period = DateRange.afterThrough(date(2026, 11, 28), date(2026, 12, 28));
    const lines = [monthly(1, 27, 80_000), monthly(2, 26, 70_000), adhoc(5_000)];
    expect(chargedCostTotal(lines, period)).toEqual(Result.ok(155_000));
  });

  it("前回の精算日の当日は数えず、今回の精算日の当日は数える", () => {
    const period = DateRange.afterThrough(date(2026, 11, 27), date(2026, 12, 27));
    expect(chargedCostTotal([monthly(1, 27, 1_000)], period)).toEqual(Result.ok(1_000));
    const before = DateRange.afterThrough(date(2026, 11, 27), date(2026, 12, 26));
    expect(chargedCostTotal([monthly(1, 27, 1_000)], before)).toEqual(Result.ok(0));
  });

  it("期間が 1 か月を超えれば、同じ項目を回数分数える。無い日は月末日", () => {
    const period = range(date(2027, 1, 1), date(2027, 3, 31));
    expect(chargedCostTotal([monthly(1, 31, 100)], period)).toEqual(Result.ok(300));
    expect(
      chargedCostTotal(
        [monthly(1, 31, 100, "variable")],
        range(date(2027, 2, 28), date(2027, 2, 28)),
      ),
    ).toEqual(Result.ok(100));
  });

  it("年払いは、更新月の引き落とし日に年額を数える。月割り積立額は数えない", () => {
    const line = annual(1, { month: 12, day: 10 }, 12_000, 1_000);
    expect(chargedCostTotal([line], range(date(2026, 12, 1), date(2026, 12, 31)))).toEqual(
      Result.ok(12_000),
    );
    expect(chargedCostTotal([line], range(date(2026, 11, 1), date(2026, 11, 30)))).toEqual(
      Result.ok(0),
    );
    expect(chargedCostTotal([line], range(date(2026, 1, 1), date(2027, 12, 31)))).toEqual(
      Result.ok(24_000),
    );
  });

  it("空の期間では、臨時固定費だけを数える", () => {
    expect(chargedCostTotal([monthly(1, 1, 5), adhoc(7)], DateRange.empty)).toEqual(Result.ok(7));
  });

  it("合計が上限（1兆円）を超えたら失敗する", () => {
    const L = Yen.totalLimit;
    const period = range(date(2027, 1, 1), date(2027, 2, 28));
    expect(
      chargedCostTotal([monthly(1, 1, L)], range(date(2027, 1, 1), date(2027, 1, 31))),
    ).toEqual(Result.ok(L));
    expect(chargedCostTotal([monthly(1, 1, L)], period)).toEqual(aboveLimit);
    expect(
      chargedCostTotal([monthly(1, 1, L), adhoc(1)], range(date(2027, 1, 1), date(2027, 1, 1))),
    ).toEqual(aboveLimit);
    expect(chargedCostTotal([adhoc(1), monthly(1, 1, L)], period)).toEqual(aboveLimit);
  });

  it("期間を 2 つに分けて求めた和と一致する（臨時固定費は片方にだけ入れる）", () => {
    fc.assert(
      fc.property(
        arbLines,
        arbDate,
        fc.nat(400),
        fc.nat(400),
        arbAmount,
        (lines, from, a, b, extra) => {
          const mid = PlainDate.addDays(from, Math.min(a, b)).unwrap();
          const to = PlainDate.addDays(from, Math.max(a, b)).unwrap();
          const whole = chargedCostTotal([...lines, adhoc(extra)], range(from, to)).unwrap();
          const left = chargedCostTotal([...lines, adhoc(extra)], range(from, mid)).unwrap();
          const right = chargedCostTotal(
            lines,
            range(PlainDate.addDays(mid, 1).unwrap(), to),
          ).unwrap();
          expect(left + right).toBe(whole);
        },
      ),
    );
  });

  it("年払いの月割り積立額は結果に影響しない", () => {
    fc.assert(
      fc.property(arbAnnual, arbAmount, arbDate, fc.nat(800), (line, installment, from, n) => {
        const period = range(from, PlainDate.addDays(from, n).unwrap());
        expect(chargedCostTotal([{ ...line, amount: bounded(installment) }], period)).toEqual(
          chargedCostTotal([line], period),
        );
      }),
    );
  });
});

describe("pendingCostTotal（まだ引き落とされていない今月の定期支出。要件 §6）", () => {
  it("例：12/28 の精算で、1/10 にカードで決済される 50,000 円だけを数える", () => {
    const pending = DateRange.between(date(2026, 12, 27), date(2027, 1, 25));
    const lines = [
      monthly(1, 27, 80_000),
      monthly(2, 25, 20_000),
      monthly(3, 10, 50_000, "occasional"),
    ];
    expect(pendingCostTotal(lines, pending)).toEqual(Result.ok(50_000));
  });

  it("年払い積立と臨時固定費の行を足しても、結果が変わらない", () => {
    fc.assert(
      fc.property(
        fc.array(arbMonthly, { maxLength: 5 }),
        arbAnnual,
        arbAmount,
        arbDate,
        fc.nat(40),
        (lines, a, extra, from, n) => {
          const pending = range(from, PlainDate.addDays(from, n).unwrap());
          expect(pendingCostTotal([...lines, a, adhoc(extra)], pending)).toEqual(
            pendingCostTotal(lines, pending),
          );
        },
      ),
    );
  });

  it("毎月の項目は、範囲に来た回数 × 行の金額。合計が上限を超えたら失敗する", () => {
    const L = Yen.totalLimit;
    expect(
      pendingCostTotal([monthly(1, 5, 3)], range(date(2027, 1, 1), date(2027, 3, 31))),
    ).toEqual(Result.ok(9));
    expect(
      pendingCostTotal([monthly(1, 5, L)], range(date(2027, 1, 1), date(2027, 2, 28))),
    ).toEqual(aboveLimit);
  });
});

describe("annualReserveBalance（まとめ払いの積立残高。要件 §6）", () => {
  const line = annual(1, { month: 11, day: 27 }, 12_000, 1_000);
  const history = (entries: readonly [PlainDate, number][]): ReserveHistory =>
    new Map([
      [costId(1), entries.map(([settledOn, amount]) => ({ settledOn, amount: bounded(amount) }))],
    ]);

  it("例：11/27 の更新当日と 12/28・1/28 に積み立てたら、2/28 の精算で 4 回分（10/28 は数えない）", () => {
    const h = history([
      [date(2026, 10, 28), 1_000],
      [date(2026, 11, 27), 1_000],
      [date(2026, 12, 28), 1_000],
      [date(2027, 1, 28), 1_000],
    ]);
    expect(annualReserveBalance([line], h, date(2027, 2, 28))).toEqual(Result.ok(4_000));
  });

  it("引き落とし日以降の最初の精算（当日を含む）では、それより前の履歴は数えず今回の月割り積立額だけになる", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 31 }),
        fc.integer({ min: 2001, max: 2090 }),
        fc.integer({ min: 0, max: 27 }),
        fc.array(fc.tuple(fc.integer({ min: 1, max: 800 }), arbAmount), { maxLength: 12 }),
        arbAmount,
        (month, day, year, after, past, installment) => {
          const l = annual(1, { month, day }, 12_000, installment);
          const renewal = dayIn(
            PlainMonth.from(year, Month.of(month).unwrap()).unwrap(),
            DayOfMonth.of(day).unwrap(),
          );
          const h = history(
            past.map(([back, amount]) => [PlainDate.addDays(renewal, -back).unwrap(), amount]),
          );
          const settledOn = PlainDate.addDays(renewal, after).unwrap();
          expect(annualReserveBalance([l], h, settledOn)).toEqual(Result.ok(installment));
        },
      ),
    );
  });

  it("引き落とし日の当日の精算は、それより前の履歴を数えず、今回の分を数える", () => {
    const h = history([[date(2026, 10, 28), 1_000]]);
    expect(annualReserveBalance([line], h, date(2026, 11, 27))).toEqual(Result.ok(1_000));
    expect(annualReserveBalance([line], h, date(2026, 11, 26))).toEqual(Result.ok(2_000));
  });

  it("履歴が無ければ今回の分だけ。年払い以外の行と臨時固定費は数えない", () => {
    expect(
      annualReserveBalance(
        [
          line,
          monthly(2, 1, 50),
          monthly(3, 1, 60, "variable"),
          monthly(4, 1, 70, "occasional"),
          adhoc(9),
        ],
        new Map(),
        date(2027, 1, 5),
      ),
    ).toEqual(Result.ok(1_000));
  });

  it("暦の下限の近くで更新日がまだ来ていなければ、すべての履歴を数える", () => {
    const early = annual(1, { month: 6, day: 1 }, 12_000, 1_000);
    const h = history([[date(1900, 1, 2), 500]]);
    expect(annualReserveBalance([early], h, date(1900, 1, 5))).toEqual(Result.ok(1_500));
    expect(annualReserveBalance([early], new Map(), date(1900, 1, 5))).toEqual(Result.ok(1_000));
  });

  it("更新日は 1 年前までさかのぼって探す（2 月 29 日をはさむ年も）", () => {
    const leap = annual(1, { month: 2, day: 29 }, 12_000, 1_000);
    // 2028-02-29 の次は 2029-02-28。その前日の精算では 2028-02-29 以降を数える
    const h = history([
      [date(2028, 2, 28), 700],
      [date(2028, 3, 1), 300],
    ]);
    expect(annualReserveBalance([leap], h, date(2029, 2, 27))).toEqual(Result.ok(1_300));
    expect(annualReserveBalance([leap], h, date(2029, 2, 28))).toEqual(Result.ok(1_000));
  });

  it("合計が上限（1兆円）を超えるか、履歴の額が上限を超えていれば失敗する", () => {
    const L = Yen.totalLimit;
    const h = history([[date(2026, 12, 28), L]]);
    expect(annualReserveBalance([line], h, date(2027, 1, 28))).toEqual(aboveLimit);
    const huge: ReserveHistory = new Map([
      [costId(1), [{ settledOn: date(2026, 12, 28), amount: Yen.nonNegative(L + 1).unwrap() }]],
    ]);
    expect(
      annualReserveBalance([annual(1, { month: 11, day: 27 }, 12_000, 0)], huge, date(2027, 1, 28)),
    ).toEqual(aboveLimit);
  });
});

describe("recentCharges（写した残高に反映されているかを選ばせる定期支出。要件 §5.3-3）", () => {
  const today = date(2026, 12, 28);
  const period = DateRange.afterThrough(date(2026, 11, 28), today);
  const ids = (lines: readonly CostLine[], unreflected: readonly number[] = []) =>
    recentCharges(lines, period, today, unreflected.map(costId)).map((c) => c.recurringCostId);

  it("例：12/28 の精算で、27 日の奨学金と 28 日の振込を、引き落とし日と額を付けて返す", () => {
    const lines = [monthly(1, 27, 10_000), monthly(2, 28, 30_000, "variable")];
    expect(recentCharges(lines, period, today, [costId(1)])).toEqual([
      {
        recurringCostId: 1,
        name: "項目",
        chargedOn: date(2026, 12, 27),
        amount: 10_000,
        unreflected: true,
      },
      {
        recurringCostId: 2,
        name: "項目",
        chargedOn: today,
        amount: 30_000,
        unreflected: false,
      },
    ]);
  });

  it("7 日前の引き落としまで返し、8 日前と、まだ来ていない引き落としは返さない", () => {
    expect(
      ids([monthly(1, 20, 1), monthly(2, 21, 1), monthly(3, 28, 1), monthly(4, 29, 1)]),
    ).toEqual([2, 3]);
  });

  it("すでに選ばれたものは、8 日以上たっても返す。期間中に引き落とし日が来ていなければ返さない", () => {
    expect(ids([monthly(1, 1, 1)], [1])).toEqual([1]);
    expect(recentCharges([monthly(1, 1, 1)], DateRange.empty, today, [costId(1)])).toEqual([]);
  });

  it("前回の精算日までの引き落としは、数えていないので返さない", () => {
    const short = DateRange.afterThrough(date(2026, 12, 27), today);
    expect(
      recentCharges([monthly(1, 27, 1), monthly(2, 28, 1)], short, today, []).map(
        (c) => c.recurringCostId,
      ),
    ).toEqual([2]);
  });

  it("期間が 1 か月を超えれば、最後の引き落とし日を返す", () => {
    const long = DateRange.afterThrough(date(2026, 10, 1), today);
    expect(recentCharges([monthly(1, 27, 1)], long, today, []).map((c) => c.chargedOn)).toEqual([
      date(2026, 12, 27),
    ]);
  });

  it("年払いは更新月だけ、年額で返す。臨時固定費と 0 円の行は返さない", () => {
    const lines = [
      annual(1, { month: 12, day: 28 }, 12_000, 1_000),
      annual(2, { month: 1, day: 28 }, 12_000, 1_000),
      monthly(3, 28, 0, "occasional"),
      adhoc(5_000),
    ];
    expect(
      recentCharges(lines, period, today, []).map((c) => [c.recurringCostId, c.amount]),
    ).toEqual([[1, 12_000]]);
  });

  it("金額が未確定の毎月変動は、額を null にして返す", () => {
    const { source } = monthly(1, 28, 0);
    if (source === "adhoc" || source.kind === "annual_reserve") {
      throw new Error("毎月の項目ではありません");
    }
    const line: CostLine = {
      state: "unconfirmed",
      source: { ...source, kind: "variable" },
      name,
    };
    expect(recentCharges([line], period, today, []).map((c) => c.amount)).toEqual([null]);
  });
});

describe("unreflectedCostTotal（引き落とし済みと数えたうち、残高に反映されていない額。要件 §6）", () => {
  const period = DateRange.afterThrough(date(2026, 11, 28), date(2026, 12, 28));

  it("選ばれた行だけを足す。年払いは年額。期間中に引き落とし日が来ていない行と臨時固定費は足さない", () => {
    const lines = [
      monthly(1, 27, 10_000),
      monthly(2, 28, 30_000),
      annual(3, { month: 12, day: 28 }, 12_000, 1_000),
      annual(4, { month: 1, day: 10 }, 24_000, 2_000),
      adhoc(5_000),
    ];
    const total = (ids: readonly number[]) => unreflectedCostTotal(lines, period, ids.map(costId));
    expect(total([])).toEqual(Result.ok(0));
    expect(total([1])).toEqual(Result.ok(10_000));
    expect(total([1, 3, 4])).toEqual(Result.ok(22_000));
  });

  it("期間中に引き落とし日が 2 回来ていても、反映されていないのは最後の 1 回分とする", () => {
    const long = DateRange.afterThrough(date(2026, 10, 28), date(2026, 12, 28));
    expect(unreflectedCostTotal([monthly(1, 27, 10_000)], long, [costId(1)])).toEqual(
      Result.ok(10_000),
    );
  });

  it("合計が上限を超えたら失敗する", () => {
    const lines = [monthly(1, 27, Yen.totalLimit), monthly(2, 27, 1)];
    expect(unreflectedCostTotal(lines, period, [costId(1), costId(2)])).toEqual(aboveLimit);
  });

  it("性質：引き落とされた額の合計を超えない", () => {
    fc.assert(
      fc.property(arbLines, arbDate, fc.integer({ min: 0, max: 100 }), (lines, from, days) => {
        const to = PlainDate.addDays(from, days).unwrap();
        const p = range(from, to);
        const all = lines.flatMap((l) => (l.source === "adhoc" ? [] : [l.source.id]));
        expect(unreflectedCostTotal(lines, p, all).unwrap()).toBeLessThanOrEqual(
          chargedCostTotal(lines, p).unwrap(),
        );
      }),
    );
  });
});

describe("まとめ払い積立（Issue #196）", () => {
  it("例1：1回8,000円・2か月ごと・2027年1月・20日（毎月28日精算）", () => {
    const biMonthly = annual(1, { intervalMonths: 2, month: 1, day: 20 }, 8_000, 4_000);
    const steps: readonly {
      readonly prev: PlainDate;
      readonly settledOn: PlainDate;
      readonly charged: number;
      readonly reserve: number;
    }[] = [
      { prev: date(2026, 12, 28), settledOn: date(2027, 1, 28), charged: 8_000, reserve: 4_000 },
      { prev: date(2027, 1, 28), settledOn: date(2027, 2, 28), charged: 0, reserve: 8_000 },
      { prev: date(2027, 2, 28), settledOn: date(2027, 3, 28), charged: 8_000, reserve: 4_000 },
      { prev: date(2027, 3, 28), settledOn: date(2027, 4, 28), charged: 0, reserve: 8_000 },
    ];
    const history: {
      readonly settledOn: PlainDate;
      readonly amount: ReturnType<typeof bounded>;
    }[] = [];
    for (const step of steps) {
      const period = DateRange.afterThrough(step.prev, step.settledOn);
      expect(chargedCostTotal([biMonthly], period)).toEqual(Result.ok(step.charged));
      expect(
        annualReserveBalance([biMonthly], new Map([[costId(1), history]]), step.settledOn),
      ).toEqual(Result.ok(step.reserve));
      history.push({ settledOn: step.settledOn, amount: bounded(4_000) });
    }
  });

  it("N=60 で前回の引き落とし日より前の積立が積立残高に入らない（当日は入る）", () => {
    const fiveYear = annual(
      1,
      { intervalMonths: 60, year: 2027, month: 1, day: 20 },
      60_000,
      1_000,
    );
    // 2027-01-19 の前回の引き落とし日は 2022-01-20（366 日よりはるかに前）
    const h: ReserveHistory = new Map([
      [
        costId(1),
        [
          { settledOn: date(2022, 1, 19), amount: bounded(1_000) },
          { settledOn: date(2022, 1, 20), amount: bounded(1_000) },
          { settledOn: date(2022, 1, 21), amount: bounded(1_000) },
          { settledOn: date(2026, 12, 28), amount: bounded(1_000) },
        ],
      ],
    ]);
    // 2022-01-20・2022-01-21・2026-12-28 の 3 件 + 今回分 1,000 = 4,000（2022-01-19 は入らない）
    expect(annualReserveBalance([fiveYear], h, date(2027, 1, 19))).toEqual(Result.ok(4_000));
    // 引き落とし当日（2027-01-20）は、それより前の履歴を数えず今回分のみ
    expect(annualReserveBalance([fiveYear], h, date(2027, 1, 20))).toEqual(Result.ok(1_000));
    // 翌日（2027-01-21）も今回分のみ
    expect(annualReserveBalance([fiveYear], h, date(2027, 1, 21))).toEqual(Result.ok(1_000));
  });

  it("まだ引かれていない定期支出（recentCharges / unreflectedCostTotal）は N か月ごとの引き落とし月だけ出る", () => {
    const biMonthly = annual(1, { intervalMonths: 2, month: 1, day: 20 }, 8_000, 4_000);
    const twoYear = annual(2, { intervalMonths: 24, year: 2027, month: 3, day: 20 }, 24_000, 1_000);
    const lines = [biMonthly, twoYear];

    // 2027-01-25：2 か月ごとの 1/20 のみ
    const jan = DateRange.afterThrough(date(2026, 12, 25), date(2027, 1, 25));
    expect(recentCharges(lines, jan, date(2027, 1, 25), []).map((c) => c.recurringCostId)).toEqual([
      1,
    ]);
    expect(unreflectedCostTotal(lines, jan, [costId(1), costId(2)])).toEqual(Result.ok(8_000));

    // 2027-02-25：どちらも引き落とし月ではない
    const feb = DateRange.afterThrough(date(2027, 1, 25), date(2027, 2, 25));
    expect(recentCharges(lines, feb, date(2027, 2, 25), [])).toEqual([]);
    expect(unreflectedCostTotal(lines, feb, [costId(1), costId(2)])).toEqual(Result.ok(0));

    // 2027-03-25：両方とも引き落とし月
    const mar27 = DateRange.afterThrough(date(2027, 2, 25), date(2027, 3, 25));
    expect(
      recentCharges(lines, mar27, date(2027, 3, 25), []).map((c) => [c.recurringCostId, c.amount]),
    ).toEqual([
      [1, 8_000],
      [2, 24_000],
    ]);
    expect(unreflectedCostTotal(lines, mar27, [costId(1), costId(2)])).toEqual(Result.ok(32_000));

    // 2028-03-25：24 か月ごとの項目は引き落としなし
    const mar28 = DateRange.afterThrough(date(2028, 2, 25), date(2028, 3, 25));
    expect(
      recentCharges(lines, mar28, date(2028, 3, 25), []).map((c) => c.recurringCostId),
    ).toEqual([1]);
    expect(unreflectedCostTotal(lines, mar28, [costId(1), costId(2)])).toEqual(Result.ok(8_000));
  });
});
