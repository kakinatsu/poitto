import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { IntervalMonths, Month, PlainMonth, Year } from "../calendar/month";
import { DayOfMonth } from "../calendar/payday";
import { Id, type RecurringCostId } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  type CostLine,
  costRef,
  initialCostLine,
  initialCostLines,
  lowVariableWarnings,
  occasionalHints,
  type PreviousActuals,
  refreshCostLines,
  renewalReminders,
  sourceKind,
} from "./cost-line";
import { type RecurringCost, reserveInstallment } from "./recurring-cost";
import { ReserveSchedule } from "./reserve-schedule";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const id = (n: number): RecurringCostId => Id.of<"RecurringCost">(n).unwrap();
const month = (m: number): Month => Month.of(m).unwrap();
const year = (y: number): Year => Year.of(y).unwrap();
const interval = (n: number): IntervalMonths => IntervalMonths.of(n).unwrap();
const day = (d: number): DayOfMonth => DayOfMonth.of(d).unwrap();
const schedule = (n: number, m: number, y: number | null = null): ReserveSchedule =>
  ReserveSchedule.of({
    intervalMonths: interval(n),
    renewalMonth: month(m),
    renewalYear: y === null ? null : year(y),
  }).unwrap();

const rent: RecurringCost = {
  kind: "fixed",
  id: id(1),
  name: text("家賃"),
  costGroup: "living",
  chargeDay: day(27),
  amount: yen(80_000),
};
const serviceA: RecurringCost = {
  kind: "annual_reserve",
  id: id(2),
  name: text("サービスA"),
  costGroup: "subscription",
  chargeDay: day(15),
  chargeAmount: Yen.input.positive(5_000).unwrap(),
  schedule: schedule(12, 11),
};
const electricity: RecurringCost = {
  referenceAmount: null,
  kind: "variable",
  id: id(3),
  name: text("電気代"),
  costGroup: "living",
  chargeDay: day(20),
};
const water: RecurringCost = {
  referenceAmount: null,
  kind: "occasional",
  id: id(4),
  name: text("水道代"),
  costGroup: "living",
  chargeDay: day(10),
};

const variableLine = (
  amount: number,
  costId = electricity.id,
): Extract<CostLine, { state: "confirmed" }> => ({
  state: "confirmed",
  edited: false,
  source: { id: costId, kind: "variable", costGroup: "living", chargeDay: day(20) },
  name: text("電気代"),
  amount: yen(amount),
});

describe("reserveInstallment（ceil(1 回の額 ÷ N)。要件 §6 端数処理ルール）", () => {
  it("例：年額 5,000 円の月割りは 417 円、N で割り切れるならそのまま", () => {
    expect(reserveInstallment(Yen.input.positive(5_000).unwrap(), interval(12))).toBe(417);
    expect(reserveInstallment(Yen.input.positive(12_000).unwrap(), interval(12))).toBe(1_000);
    expect(reserveInstallment(Yen.input.positive(8_401).unwrap(), interval(2))).toBe(4_201);
    expect(reserveInstallment(Yen.input.positive(1).unwrap(), interval(12))).toBe(1);
  });

  it("1 回の額 ≦ m × N < 1 回の額 ＋ N", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.integer({ min: 2, max: 60 }),
        (charge, n) => {
          const m = reserveInstallment(Yen.input.positive(charge).unwrap(), interval(n));
          expect(charge).toBeLessThanOrEqual(m * n);
          expect(m * n).toBeLessThan(charge + n);
        },
      ),
    );
  });
});

describe("initialCostLine（下書きの行の初期状態。要件 §5.3-2、schema §5.2）", () => {
  it("毎月定額は既定額、まとめ払い積立は月割り、不定期は 0 円で確定。毎月変動だけが未確定", () => {
    expect(initialCostLine(rent)).toEqual({
      state: "confirmed",
      edited: false,
      source: { id: 1, kind: "fixed", costGroup: "living", chargeDay: 27 },
      name: "家賃",
      amount: 80_000,
    });
    expect(initialCostLine(serviceA)).toEqual({
      state: "confirmed",
      edited: false,
      source: {
        id: 2,
        kind: "annual_reserve",
        costGroup: "subscription",
        chargeDay: 15,
        chargeAmount: 5_000,
        schedule: serviceA.schedule,
      },
      name: "サービスA",
      amount: 417,
    });
    const biMonthly: RecurringCost = {
      ...serviceA,
      id: id(8),
      chargeAmount: Yen.input.positive(8_401).unwrap(),
      schedule: schedule(2, 1),
    };
    expect(initialCostLine(biMonthly)).toMatchObject({
      state: "confirmed",
      amount: 4_201,
      source: { chargeAmount: 8_401, schedule: biMonthly.schedule },
    });
    expect(initialCostLine(electricity)).toEqual({
      state: "unconfirmed",
      source: { id: 3, kind: "variable", costGroup: "living", chargeDay: 20 },
      name: "電気代",
    });
    expect(initialCostLine(water)).toEqual({
      state: "confirmed",
      edited: false,
      source: { id: 4, kind: "occasional", costGroup: "living", chargeDay: 10 },
      name: "水道代",
      amount: 0,
    });
    expect(costRef(rent)).toStrictEqual({
      id: 1,
      kind: "fixed",
      costGroup: "living",
      chargeDay: 27,
    });
    expect(costRef(electricity)).toStrictEqual({
      id: 3,
      kind: "variable",
      costGroup: "living",
      chargeDay: 20,
    });
    expect(costRef(water)).toStrictEqual({
      id: 4,
      kind: "occasional",
      costGroup: "living",
      chargeDay: 10,
    });
  });
});

describe("lowVariableWarnings（低い変動費の確認。要件 §5.3-2）", () => {
  const previous: PreviousActuals = new Map([[electricity.id, yen(10_000)]]);

  it("0 円、または前回実績の 50% 未満なら警告する。ちょうど 50% は警告しない", () => {
    expect(lowVariableWarnings([variableLine(0)], previous)).toEqual([
      { recurringCostId: 3, name: "電気代", amount: 0, previous: 10_000 },
    ]);
    expect(lowVariableWarnings([variableLine(4_999)], previous)).toHaveLength(1);
    expect(lowVariableWarnings([variableLine(5_000)], previous)).toEqual([]);
  });

  it("前回実績が 0 円でも、0 円の入力は警告する", () => {
    expect(
      lowVariableWarnings([variableLine(0)], new Map([[electricity.id, yen(0)]])),
    ).toHaveLength(1);
  });

  it("前回実績が無ければ（初回の精算など）警告しない", () => {
    expect(lowVariableWarnings([variableLine(0)], new Map())).toEqual([]);
    expect(lowVariableWarnings([variableLine(0, id(99))], previous)).toEqual([]);
  });

  it("毎月変動の確定した行だけを見る（未確定・臨時固定費・ほかの発生パターンは見ない）", () => {
    const lines: readonly CostLine[] = [
      {
        state: "unconfirmed",
        source: { id: electricity.id, kind: "variable", costGroup: "living", chargeDay: day(20) },
        name: text("電気代"),
      },
      { state: "confirmed", edited: false, source: "adhoc", name: text("臨時"), amount: yen(0) },
      {
        state: "confirmed",
        edited: false,
        source: { id: electricity.id, kind: "occasional", costGroup: "living", chargeDay: day(20) },
        name: text("水道代"),
        amount: yen(0),
      },
    ];
    expect(lowVariableWarnings(lines, previous)).toEqual([]);
  });

  it("未確定の行は、状態で除く（DB の行から組み立てるときに余分な amount が残っていても警告しない）", () => {
    const withStrayAmount = {
      state: "unconfirmed",
      source: { id: electricity.id, kind: "variable", costGroup: "living", chargeDay: day(20) },
      name: text("電気代"),
      amount: yen(0),
    } as const;
    const line: CostLine = withStrayAmount;
    expect(lowVariableWarnings([line], previous)).toEqual([]);
  });

  it("前回実績が無ければ空。amount × 2 < previous または amount = 0 のときだけ警告がある", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100_000_000 }),
        fc.option(fc.integer({ min: 0, max: 100_000_000 })),
        (amount, before) => {
          const prev: PreviousActuals =
            before === null ? new Map() : new Map([[electricity.id, yen(before)]]);
          const warned = lowVariableWarnings([variableLine(amount)], prev).length > 0;
          expect(warned).toBe(before !== null && (amount === 0 || amount * 2 < before));
        },
      ),
    );
  });
});

describe("sourceKind（行の出どころの発生パターン）", () => {
  it("臨時固定費は adhoc、定期支出の行はその発生パターン", () => {
    expect(sourceKind("adhoc")).toBe("adhoc");
    expect(
      sourceKind({ id: electricity.id, kind: "variable", costGroup: "living", chargeDay: day(20) }),
    ).toBe("variable");
    expect(
      sourceKind({ id: rent.id, kind: "fixed", costGroup: "living", chargeDay: day(27) }),
    ).toBe("fixed");
  });
});

describe("occasionalHints（今月請求の可能性あり。要件 §5.3-2）", () => {
  it("前回 0 円だった不定期の項目だけを返す。初回や前回発生した項目は返さない", () => {
    const costs = [rent, electricity, water, { ...water, id: id(5) }, { ...water, id: id(6) }];
    const previous: PreviousActuals = new Map([
      [water.id, yen(0)],
      [id(5), yen(3_000)],
      [rent.id, yen(0)],
      [electricity.id, yen(0)],
    ]);
    expect(occasionalHints(costs, previous)).toEqual([4]);
  });
});

describe("renewalReminders（引き落とし月のリマインド。要件 §5.3-2）", () => {
  const payMonth = (y: number, m: number): PlainMonth => PlainMonth.from(y, month(m)).unwrap();

  it("給料月が引き落とし月と一致するまとめ払い積立の項目だけを返す", () => {
    const costs = [
      rent,
      serviceA,
      { ...serviceA, id: id(7), schedule: schedule(12, 12) },
      { ...serviceA, id: id(8), schedule: schedule(2, 1) },
      { ...serviceA, id: id(9), schedule: schedule(24, 3, 2027) },
    ];
    expect(renewalReminders(costs, payMonth(2026, 11))).toEqual([2, 8]);
    expect(renewalReminders(costs, payMonth(2026, 12))).toEqual([7]);
    expect(renewalReminders(costs, payMonth(2027, 1))).toEqual([8]);
    expect(renewalReminders(costs, payMonth(2027, 2))).toEqual([]);
    expect(renewalReminders(costs, payMonth(2027, 3))).toEqual([8, 9]);
    expect(renewalReminders(costs, payMonth(2028, 3))).toEqual([8]);
    expect(renewalReminders(costs, payMonth(2029, 3))).toEqual([8, 9]);
  });

  it("まとめ払い積立かどうかは kind で判定する（余分な schedule を持つ毎月定額は返さない）", () => {
    const withStraySchedule = { ...rent, schedule: schedule(12, 11) };
    const costs: readonly RecurringCost[] = [withStraySchedule, serviceA];
    expect(renewalReminders(costs, payMonth(2026, 11))).toEqual([2]);
  });
});

describe("下書きの初期化とマスタ再反映（要件 §5.3）", () => {
  it("initialCostLines はマスタごとに initialCostLine を並べる", () => {
    fc.assert(
      fc.property(fc.shuffledSubarray([rent, serviceA, electricity, water]), (costs) => {
        expect(initialCostLines(costs)).toEqual(costs.map(initialCostLine));
      }),
    );
  });

  it("未確定の行に古い edited フラグが余分にあっても手入力として扱わない", () => {
    const stray = {
      state: "unconfirmed",
      source: { id: electricity.id, kind: "variable", costGroup: "living", chargeDay: day(20) },
      name: electricity.name,
      edited: true,
    } as const;
    const now = { ...rent, id: electricity.id };
    expect(refreshCostLines([stray], [now])).toEqual([initialCostLine(now)]);
  });

  it("手入力と臨時行を保つ。古い既定値・アーカイブ・未確定・新規追加を処理し、再適用しても同じ", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.boolean(),
        (amount, keepEditedActive) => {
          const updated = {
            ...rent,
            amount: yen(amount),
            name: text("新家賃"),
          } satisfies RecurringCost;
          const changedElectricity = {
            ...rent,
            id: electricity.id,
            amount: yen(24),
          } satisfies RecurringCost;
          const edited = { ...variableLine(amount, id(7)), edited: true } satisfies CostLine;
          const adhoc = {
            state: "confirmed",
            source: "adhoc",
            name: text("臨時"),
            amount: yen(901),
            edited: true,
          } satisfies CostLine;
          const uneditedAdhoc = {
            state: "confirmed",
            source: "adhoc",
            name: text("臨時未編集"),
            amount: yen(100),
            edited: false,
          } satisfies CostLine;
          const newCost = { ...water, id: id(9) };
          const newMaster = [
            updated,
            changedElectricity,
            ...(keepEditedActive ? [{ ...rent, id: id(7) }] : []),
            newCost,
          ];
          const lines = [
            initialCostLine(rent),
            edited,
            initialCostLine(electricity),
            initialCostLine(serviceA),
            adhoc,
            uneditedAdhoc,
          ];
          const refreshed = refreshCostLines(lines, newMaster);
          expect(refreshed).toEqual([
            initialCostLine(updated),
            edited,
            initialCostLine(changedElectricity),
            adhoc,
            uneditedAdhoc,
            initialCostLine(newCost),
          ]);
          expect(refreshCostLines(refreshed, newMaster)).toEqual(refreshed);
        },
      ),
    );
  });
});
