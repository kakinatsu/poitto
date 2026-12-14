import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Month, PlainMonth } from "../calendar/month";
import { DayOfMonth } from "../calendar/payday";
import { Id, type RecurringCostId } from "../ids";
import { type BoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import type { PreviousActuals } from "./cost-line";
import {
  type CostLine,
  initialCostLine,
  initialCostLines,
  lowVariableWarnings,
  occasionalHints,
  type RecurringCost,
  refreshCostLines,
  renewalReminders,
} from "./recurring-cost-line";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const id = (n: number): RecurringCostId => Id.of<"RecurringCost">(n).unwrap();
const month = (m: number): Month => Month.of(m).unwrap();
const day = (d: number): DayOfMonth => DayOfMonth.of(d).unwrap();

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
  annualAmount: Yen.input.positive(5_000).unwrap(),
  renewalMonth: month(11),
};
const electricity: RecurringCost = {
  kind: "variable",
  id: id(3),
  name: text("電気代"),
  costGroup: "living",
  chargeDay: day(10),
  referenceAmount: null,
};
const water: RecurringCost = {
  kind: "occasional",
  id: id(4),
  name: text("水道代"),
  costGroup: "living",
  chargeDay: day(20),
  referenceAmount: null,
};

const variableLine = (
  amount: number,
  costId = electricity.id,
): Extract<CostLine, { state: "confirmed" }> => ({
  state: "confirmed",
  edited: false,
  source: { id: costId, kind: "variable", costGroup: "living", chargeDay: day(10) },
  name: text("電気代"),
  amount: yen(amount),
});

describe("initialCostLine・initialCostLines（要件 §5.3-2、schema §5.2）", () => {
  it("引き落とし日や年払い情報を写し、毎月変動だけが未確定になる", () => {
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
        renewalMonth: 11,
        annualAmount: 5_000,
      },
      name: "サービスA",
      amount: 417,
    });
    expect(initialCostLine(electricity)).toEqual({
      state: "unconfirmed",
      source: { id: 3, kind: "variable", costGroup: "living", chargeDay: 10 },
      name: "電気代",
    });
    expect(initialCostLine(water)).toEqual({
      state: "confirmed",
      edited: false,
      source: { id: 4, kind: "occasional", costGroup: "living", chargeDay: 20 },
      name: "水道代",
      amount: 0,
    });
  });

  it("性質：initialCostLines で unconfirmed になるのは variable だけ", () => {
    fc.assert(
      fc.property(fc.shuffledSubarray([rent, serviceA, electricity, water]), (costs) => {
        const lines = initialCostLines(costs);
        expect(lines).toHaveLength(costs.length);
        for (const [i, line] of lines.entries()) {
          expect(line.state === "unconfirmed").toBe(costs[i]?.kind === "variable");
        }
      }),
    );
  });
});

describe("refreshCostLines（要件 §5.3、domain-design §4.3）", () => {
  it("未確定行の余分な edited フラグは無視し、最新マスタで作り直す", () => {
    const stray = {
      state: "unconfirmed",
      source: { id: electricity.id, kind: "variable", costGroup: "living", chargeDay: day(10) },
      name: electricity.name,
      edited: true,
    } as const;
    const now: RecurringCost = { ...rent, id: electricity.id };
    expect(refreshCostLines([stray], [now])).toEqual([initialCostLine(now)]);
  });

  it("性質：edited な行と adhoc は変化せず、同じマスタへの再適用は冪等", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000_000 }),
        fc.boolean(),
        (amount, keepEditedActive) => {
          const updated: RecurringCost = {
            ...rent,
            amount: yen(amount),
            name: text("新家賃"),
          };
          const changedElectricity: RecurringCost = {
            ...rent,
            id: electricity.id,
            amount: yen(24),
          };
          const edited: CostLine = { ...variableLine(amount, id(7)), edited: true };
          const adhoc: CostLine = {
            state: "confirmed",
            source: "adhoc",
            name: text("臨時"),
            amount: yen(901),
            edited: true,
          };
          const adhocUnedited: CostLine = {
            state: "confirmed",
            source: "adhoc",
            name: text("臨時2"),
            amount: yen(500),
            edited: false,
          };
          const newCost: RecurringCost = { ...water, id: id(9) };
          const newMaster: readonly RecurringCost[] = [
            updated,
            changedElectricity,
            ...(keepEditedActive ? [{ ...rent, id: id(7) }] : []),
            newCost,
          ];
          const lines: readonly CostLine[] = [
            initialCostLine(rent),
            edited,
            initialCostLine(electricity),
            initialCostLine(serviceA),
            adhoc,
            adhocUnedited,
          ];
          const refreshed = refreshCostLines(lines, newMaster);
          expect(refreshed).toEqual([
            initialCostLine(updated),
            edited,
            initialCostLine(changedElectricity),
            adhoc,
            adhocUnedited,
            initialCostLine(newCost),
          ]);
          expect(refreshCostLines(refreshed, newMaster)).toEqual(refreshed);
        },
      ),
    );
  });
});

describe("lowVariableWarnings・occasionalHints・renewalReminders", () => {
  const previous: PreviousActuals = new Map([[electricity.id, yen(10_000)]]);

  it("lowVariableWarnings：未確定・adhoc・他の発生パターンを除き、0 円か 50% 未満だけを警告する", () => {
    const strayUnconfirmed = {
      state: "unconfirmed",
      source: { id: electricity.id, kind: "variable", costGroup: "living", chargeDay: day(10) },
      name: text("電気代"),
      amount: yen(0),
    } as const;
    const adhoc: CostLine = {
      state: "confirmed",
      edited: false,
      source: "adhoc",
      name: text("臨時"),
      amount: yen(0),
    };
    const fixedSameId: CostLine = {
      state: "confirmed",
      edited: false,
      source: { id: electricity.id, kind: "fixed", costGroup: "living", chargeDay: day(27) },
      name: text("固定"),
      amount: yen(0),
    };
    const annualSameId: CostLine = {
      state: "confirmed",
      edited: false,
      source: {
        id: electricity.id,
        kind: "annual_reserve",
        costGroup: "subscription",
        chargeDay: day(15),
        renewalMonth: month(11),
        annualAmount: Yen.input.positive(12_000).unwrap(),
      },
      name: text("年払い"),
      amount: yen(0),
    };
    const occ: CostLine = {
      state: "confirmed",
      edited: false,
      source: { id: electricity.id, kind: "occasional", costGroup: "living", chargeDay: day(20) },
      name: text("水道代"),
      amount: yen(0),
    };
    expect(
      lowVariableWarnings([strayUnconfirmed, adhoc, fixedSameId, annualSameId, occ], previous),
    ).toEqual([]);
    expect(lowVariableWarnings([variableLine(4_999)], previous)).toEqual([
      { recurringCostId: 3, name: "電気代", amount: 4_999, previous: 10_000 },
    ]);
    expect(lowVariableWarnings([variableLine(5_000)], previous)).toEqual([]);
    // 前回実績なしなら 0 円でも警告しない / 前回実績が 0 円でも今回 0 円なら警告する
    expect(lowVariableWarnings([variableLine(0)], new Map())).toEqual([]);
    expect(
      lowVariableWarnings([variableLine(0)], new Map([[electricity.id, yen(0)]])),
    ).toHaveLength(1);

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

  it("occasionalHints：前回 0 円だった不定期の項目だけを返す", () => {
    const costs: readonly RecurringCost[] = [
      rent,
      electricity,
      water,
      { ...water, id: id(5) },
      { ...water, id: id(6) },
    ];
    const prev: PreviousActuals = new Map([
      [water.id, yen(0)],
      [id(5), yen(3_000)],
      [rent.id, yen(0)],
      [electricity.id, yen(0)],
    ]);
    expect(occasionalHints(costs, prev)).toEqual([4]);
  });

  it("renewalReminders：給料月が更新月と一致する年払いの項目だけを返す", () => {
    const payMonth = (m: number): PlainMonth => PlainMonth.from(2026, month(m)).unwrap();
    const withStrayMonth = { ...rent, renewalMonth: month(11) };
    const costs: readonly RecurringCost[] = [
      withStrayMonth,
      serviceA,
      { ...serviceA, id: id(7), renewalMonth: month(12) },
    ];
    expect(renewalReminders(costs, payMonth(11))).toEqual([2]);
    expect(renewalReminders(costs, payMonth(12))).toEqual([7]);
    expect(renewalReminders(costs, payMonth(1))).toEqual([]);
  });
});
