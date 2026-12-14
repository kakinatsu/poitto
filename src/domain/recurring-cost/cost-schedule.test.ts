import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { Month, PlainMonth } from "../calendar/month";
import { DayOfMonth, dayIn } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import type { DateRange } from "../calendar/weekday";
import { Id, type RecurringCostId } from "../ids";
import { type BoundedYen, type PositiveBoundedYen, Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  annualReserveBalance,
  chargedCostTotal,
  pendingCostTotal,
  type ReserveHistory,
} from "./cost-schedule";
import type { ConfirmedCostLine } from "./recurring-cost-line";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const pos = (n: number): PositiveBoundedYen => Yen.input.positive(n).unwrap();
const text = (s: string): NonEmptyText => NonEmptyText.of(s).unwrap();
const id = (n: number): RecurringCostId => Id.of<"RecurringCost">(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const day = (d: number): DayOfMonth => DayOfMonth.of(d).unwrap();
const month = (m: number): Month => Month.of(m).unwrap();

const fixedLine = (costId: number, chargeDay: number, amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  edited: false,
  source: { id: id(costId), kind: "fixed", costGroup: "living", chargeDay: day(chargeDay) },
  name: text(`定期${costId}`),
  amount: yen(amount),
});

const annualLine = (
  costId: number,
  chargeDay: number,
  renewalMonth: number,
  annualAmount: number,
  installment: number,
): ConfirmedCostLine => ({
  state: "confirmed",
  edited: false,
  source: {
    id: id(costId),
    kind: "annual_reserve",
    costGroup: "subscription",
    chargeDay: day(chargeDay),
    renewalMonth: month(renewalMonth),
    annualAmount: pos(annualAmount),
  },
  name: text(`年払${costId}`),
  amount: yen(installment),
});

const adhocLine = (amount: number): ConfirmedCostLine => ({
  state: "confirmed",
  edited: true,
  source: "adhoc",
  name: text("臨時"),
  amount: yen(amount),
});

const naiveChargeCount = (range: DateRange, chargeDay: DayOfMonth): number => {
  if (range.from > range.to) return 0;
  let count = 0;
  for (let d = range.from; d <= range.to; d = PlainDate.addDays(d, 1).unwrap()) {
    if (d === dayIn(PlainMonth.of(d), chargeDay)) count += 1;
  }
  return count;
};

describe("chargedCostTotal（要件 §6、domain-design §3.3・§4.3）", () => {
  it("空期間・境界日・月末丸め・複数月・年またぎ・年払いを正しく計算する", () => {
    const empty: DateRange = { from: date(2026, 12, 28), to: date(2026, 12, 27) };
    expect(chargedCostTotal([fixedLine(1, 27, 80_000)], empty)).toBe(0);
    // adhoc は期間が空でも支払い済みとみなす
    expect(chargedCostTotal([adhocLine(70_000)], empty)).toBe(70_000);

    // 境界ちょうど：1 日だけの期間
    expect(
      chargedCostTotal([fixedLine(1, 27, 80_000)], {
        from: date(2026, 12, 27),
        to: date(2026, 12, 27),
      }),
    ).toBe(80_000);
    expect(
      chargedCostTotal([fixedLine(1, 27, 80_000)], {
        from: date(2026, 12, 28),
        to: date(2026, 12, 31),
      }),
    ).toBe(0);
    expect(
      chargedCostTotal([fixedLine(1, 27, 80_000)], {
        from: date(2026, 12, 1),
        to: date(2026, 12, 26),
      }),
    ).toBe(0);

    // 同月内の別範囲（両方から外れる）
    expect(
      chargedCostTotal([fixedLine(1, 15, 1_000)], {
        from: date(2026, 12, 16),
        to: date(2026, 12, 20),
      }),
    ).toBe(0);

    // 月末丸め（31日 → 2/28, うるう年 2/29）と複数月・年またぎ（11/28 〜 3/5 の 31 日は 11/30, 12/31, 1/31, 2/28 の 4 回）
    expect(
      chargedCostTotal([fixedLine(1, 31, 10_000)], {
        from: date(2026, 11, 28),
        to: date(2027, 3, 5),
      }),
    ).toBe(40_000);
    expect(
      chargedCostTotal([fixedLine(1, 31, 10_000)], {
        from: date(2028, 2, 29),
        to: date(2028, 2, 29),
      }),
    ).toBe(10_000);

    // 1 年またぎ（2026-12-01 〜 2027-12-31 の同じ月）
    expect(
      chargedCostTotal([fixedLine(1, 15, 1_000)], {
        from: date(2026, 12, 1),
        to: date(2027, 12, 31),
      }),
    ).toBe(13_000);

    // 年払い（空期間、同じ年の更新日境界、前年からの年またぎ、複数年）
    const sub = annualLine(2, 15, 11, 12_000, 1_000);
    expect(chargedCostTotal([sub], empty)).toBe(0);
    expect(chargedCostTotal([sub], { from: date(2026, 11, 15), to: date(2026, 11, 15) })).toBe(
      12_000,
    );
    expect(chargedCostTotal([sub], { from: date(2026, 11, 16), to: date(2026, 12, 31) })).toBe(0);
    expect(chargedCostTotal([sub], { from: date(2026, 1, 1), to: date(2026, 11, 14) })).toBe(0);
    expect(chargedCostTotal([sub], { from: date(2026, 11, 1), to: date(2028, 12, 1) })).toBe(
      36_000,
    );
    expect(chargedCostTotal([sub], { from: date(2026, 12, 1), to: date(2027, 10, 31) })).toBe(0);
  });

  it("性質：期間を 2 つに分けて求めた和と一致し、annual_reserve の月割り積立額は影響しない", () => {
    const start2025 = date(2025, 1, 1);
    const arbDate = fc
      .integer({ min: 0, max: 1100 })
      .map((n) => PlainDate.addDays(start2025, n).unwrap());

    fc.assert(
      fc.property(
        arbDate,
        arbDate,
        arbDate,
        fc.integer({ min: 1, max: 31 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        (a, b, mid, d, m, amount, installment) => {
          const period = a <= b ? { from: a, to: b } : { from: b, to: a };
          const fixed = fixedLine(1, d, amount);
          const ann1 = annualLine(2, d, m, amount, installment);
          const ann2 = annualLine(2, d, m, amount, installment + 500);
          expect(chargedCostTotal([ann1], period)).toBe(chargedCostTotal([ann2], period));
          expect(chargedCostTotal([fixed], period)).toBe(amount * naiveChargeCount(period, day(d)));
          if (mid >= period.from && mid < period.to) {
            const left = { from: period.from, to: mid };
            const right = { from: PlainDate.addDays(mid, 1).unwrap(), to: period.to };
            const lines = [fixed, ann1];
            expect(chargedCostTotal(lines, left) + chargedCostTotal(lines, right)).toBe(
              chargedCostTotal(lines, period),
            );
          }
        },
      ),
    );
  });
});

describe("pendingCostTotal（要件 §6、domain-design §3.3・§4.3）", () => {
  it("空期間や 2 ヶ月またぎでも引き落とし対象を正しく合計し、annual_reserve と adhoc を足しても変わらない", () => {
    const pending: DateRange = { from: date(2026, 12, 28), to: date(2027, 1, 24) };
    const varLine: ConfirmedCostLine = {
      state: "confirmed",
      edited: true,
      source: { id: id(3), kind: "variable", costGroup: "living", chargeDay: day(10) },
      name: text("電気"),
      amount: yen(8_000),
    };
    const occLine: ConfirmedCostLine = {
      state: "confirmed",
      edited: true,
      source: { id: id(4), kind: "occasional", costGroup: "living", chargeDay: day(20) },
      name: text("水道"),
      amount: yen(3_000),
    };
    const base = [fixedLine(1, 27, 80_000), varLine, occLine];
    expect(pendingCostTotal(base, pending)).toBe(11_000);
    expect(pendingCostTotal(base, { from: date(2026, 12, 28), to: date(2026, 12, 27) })).toBe(0);
    expect(pendingCostTotal(base, { from: date(2026, 12, 1), to: date(2027, 1, 31) })).toBe(91_000);

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 31 }),
        fc.integer({ min: 1, max: 12 }),
        (extra, d, m) => {
          const withExtra = [
            ...base,
            annualLine(5, d, m, extra, Math.ceil(extra / 12)),
            adhocLine(extra),
          ];
          expect(pendingCostTotal(withExtra, pending)).toBe(pendingCostTotal(base, pending));
        },
      ),
    );
  });
});

describe("annualReserveBalance（要件 §6、domain-design §3.3・§4.3）", () => {
  const sub = annualLine(10, 15, 11, 12_000, 1_000);

  it("更新月の引き落とし日当日・翌日・前年からの積立・1900年境界・非年払い行を正しく扱う", () => {
    // 更新日 11/15 より前の過去精算（10/28）だけがある 11/15 当日の精算：10/28 の積立は消化され、当日分（1,000円）が次の積立 1 回目
    const beforeRenewalHistory: ReserveHistory = new Map([
      [id(10), [{ settledOn: date(2026, 10, 28), amount: yen(1_000) }]],
    ]);
    expect(annualReserveBalance([sub], beforeRenewalHistory, date(2026, 11, 15))).toBe(1_000);

    // 11/15 当日の精算（1,000）の次の 12/28 の精算では、11/15 当日分（>= lastRenewal）も含めて 2,000 円になる
    const withRenewalDayHistory: ReserveHistory = new Map([
      [
        id(10),
        [
          { settledOn: date(2026, 10, 28), amount: yen(1_000) },
          { settledOn: date(2026, 11, 15), amount: yen(1_000) },
        ],
      ],
    ]);
    expect(annualReserveBalance([sub], withRenewalDayHistory, date(2026, 12, 28))).toBe(2_000);

    // 翌年 2027-01-28（更新月より前）：2026-11-15 が前回の更新日になる
    expect(annualReserveBalance([sub], withRenewalDayHistory, date(2027, 1, 28))).toBe(2_000);

    // history が空の項目、および adhoc / fixed 行は無視
    expect(
      annualReserveBalance(
        [fixedLine(1, 27, 80_000), adhocLine(5_000)],
        withRenewalDayHistory,
        date(2026, 12, 28),
      ),
    ).toBe(0);
    expect(
      annualReserveBalance(
        [annualLine(99, 15, 11, 12_000, 1_000)],
        withRenewalDayHistory,
        date(2026, 12, 28),
      ),
    ).toBe(1_000);

    // 1900 年の更新月より前（前年が存在しない）でも全履歴・履歴なし行ともに合算して落ちない
    const h1900: ReserveHistory = new Map([
      [id(10), [{ settledOn: date(1900, 1, 5), amount: yen(1_000) }]],
    ]);
    expect(annualReserveBalance([sub], h1900, date(1900, 1, 15))).toBe(2_000);
    expect(
      annualReserveBalance([annualLine(99, 15, 11, 12_000, 1_000)], h1900, date(1900, 1, 15)),
    ).toBe(1_000);

    // adhoc・fixed・variable・occasional 行は積立残高に含まれない
    const occSample: Parameters<typeof chargedCostTotal>[0][number] = {
      ...sub,
      source: { id: id(2), kind: "occasional", costGroup: "living", chargeDay: day(20) },
      amount: yen(3_000),
    };
    const varSample: Parameters<typeof chargedCostTotal>[0][number] = {
      ...sub,
      source: { id: id(4), kind: "variable", costGroup: "living", chargeDay: day(10) },
      amount: yen(4_000),
    };
    expect(
      annualReserveBalance(
        [occSample, fixedLine(3, 27, 5_000), varSample, adhocLine(6_000)],
        h1900,
        date(2026, 12, 28),
      ),
    ).toBe(0);

    // 期間が月・年をまたいで逆順（from > to）のときは 0 円になる（occasional も期間内引き落としで計上）
    expect(chargedCostTotal([occSample], { from: date(2026, 6, 1), to: date(2026, 4, 1) })).toBe(0);
    expect(chargedCostTotal([sub], { from: date(2028, 1, 1), to: date(2026, 1, 1) })).toBe(0);
    expect(chargedCostTotal([occSample], { from: date(2026, 5, 1), to: date(2026, 5, 31) })).toBe(
      3_000,
    );
  });

  it("性質：更新月の引き落とし日の直後の精算では、その精算の月割り積立額だけになる", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 31 }),
        fc.integer({ min: 1, max: 100_000 }),
        fc.array(fc.integer({ min: 1, max: 300 }), { maxLength: 10 }),
        (m, d, inst, daysBefore) => {
          const renewal = dayIn(PlainMonth.from(2026, month(m)).unwrap(), day(d));
          const settledOn = PlainDate.addDays(renewal, 1).unwrap();
          const line = annualLine(10, d, m, inst * 12, inst);
          const history: ReserveHistory = new Map([
            [
              id(10),
              daysBefore.map((offset) => ({
                settledOn: PlainDate.addDays(renewal, -offset).unwrap(),
                amount: yen(inst),
              })),
            ],
          ]);
          expect(annualReserveBalance([line], history, settledOn)).toBe(inst);
        },
      ),
    );
  });
});
