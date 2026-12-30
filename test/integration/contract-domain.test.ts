// contract（入口の形）と domain（値の型）の範囲がそろっているかを確かめる（coding-guide §4.6）。
// contract は domain を import できないので（coding-guide §2.3）、同じ上限を 2 か所に書いている。
// 片方だけを直したときに、ここで落ちる。
// 確かめる約束：contract が受け付けた値は、api でドメインの型に変換するときに必ず成功する。
// 逆向き（domain が受け付ける値を contract も受け付ける）も確かめ、contract が狭すぎる誤りも見つける。
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  boundedAmount,
  INPUT_AMOUNT_LIMIT,
  nonNegativeInputAmount,
  positiveInputAmount,
  TOTAL_AMOUNT_LIMIT,
} from "../../src/contract/amount";
import {
  dayOfMonth,
  month,
  offsetDays,
  PLAIN_DATE_MIN,
  plainDate,
  plainMonth,
  year,
} from "../../src/contract/calendar";
import { entityId } from "../../src/contract/id";
import {
  INTERVAL_MONTHS_MAX,
  INTERVAL_MONTHS_MIN,
  intervalMonths,
  UpdateRecurringCostsRequest,
} from "../../src/contract/recurring-cost";
import { ratioBp } from "../../src/contract/settings";
import { name } from "../../src/contract/text";
import { IntervalMonths, Month, PlainMonth, Year } from "../../src/domain/calendar/month";
import { DayOfMonth, OffsetDays } from "../../src/domain/calendar/payday";
import { PlainDate } from "../../src/domain/calendar/plain-date";
import { Id } from "../../src/domain/ids";
import { RatioBp } from "../../src/domain/money/ratio-bp";
import { Yen } from "../../src/domain/money/yen";
import { NonEmptyText } from "../../src/domain/non-empty-text";
import { ReserveSchedule } from "../../src/domain/recurring-cost/reserve-schedule";

// 境界の前後を多めに出す整数
const integers = fc.oneof(
  fc.integer({ min: -100, max: 100 }),
  fc.integer({ min: 9_999_990, max: 10_000_010 }),
  fc.integer({ min: 99_999_990, max: 100_000_010 }),
  fc.integer({ min: 999_999_999_990, max: 1_000_000_000_010 }),
  fc.constantFrom(Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER),
  fc.integer(),
);

const numbers = fc.oneof(integers, fc.double(), fc.constantFrom(0.5, -0, 2 ** 53));

describe("金額の上限", () => {
  it("contract と domain の上限が同じ", () => {
    expect(INPUT_AMOUNT_LIMIT).toBe(Yen.inputLimit);
    expect(TOTAL_AMOUNT_LIMIT).toBe(Yen.totalLimit);
  });
  it("positiveInputAmount ⇔ Yen.input.positive", () => {
    fc.assert(
      fc.property(numbers, (n) => {
        expect(positiveInputAmount.safeParse(n).success).toBe(Yen.input.positive(n).isOk());
      }),
    );
  });
  it("nonNegativeInputAmount ⇔ Yen.input.nonNegative", () => {
    fc.assert(
      fc.property(numbers, (n) => {
        expect(nonNegativeInputAmount.safeParse(n).success).toBe(Yen.input.nonNegative(n).isOk());
      }),
    );
  });
  it("boundedAmount ⇔ Yen.bounded", () => {
    fc.assert(
      fc.property(numbers, (n) => {
        expect(boundedAmount.safeParse(n).success).toBe(Yen.bounded(n).isOk());
      }),
    );
  });
});

describe("暦", () => {
  it("暦日の範囲が PlainDate と同じ", () => {
    expect(PLAIN_DATE_MIN).toBe(PlainDate.toIsoString(PlainDate.min));
    expect(plainDate.safeParse(PlainDate.toIsoString(PlainDate.max)).success).toBe(true);
  });
  it("plainDate が受け付ける日付は、PlainDate.of で必ず作れる", () => {
    const pad = (n: number, width: number) => String(n).padStart(width, "0");
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 9999 }),
        fc.integer({ min: 0, max: 13 }),
        fc.integer({ min: 0, max: 32 }),
        (y, m, d) => {
          const s = `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
          expect(plainDate.safeParse(s).success).toBe(PlainDate.of(y, m, d).isOk());
        },
      ),
    );
  });
  it("dayOfMonth ⇔ DayOfMonth.of、offsetDays ⇔ OffsetDays.of、month ⇔ Month.of、year ⇔ Year.of、intervalMonths ⇔ IntervalMonths.of", () => {
    expect(INTERVAL_MONTHS_MIN).toBe(IntervalMonths.min);
    expect(INTERVAL_MONTHS_MAX).toBe(IntervalMonths.max);
    fc.assert(
      fc.property(numbers, (n) => {
        expect(dayOfMonth.safeParse(n).success).toBe(DayOfMonth.of(n).isOk());
        expect(offsetDays.safeParse(n).success).toBe(OffsetDays.of(n).isOk());
        expect(month.safeParse(n).success).toBe(Month.of(n).isOk());
        expect(year.safeParse(n).success).toBe(Year.of(n).isOk());
        expect(intervalMonths.safeParse(n).success).toBe(IntervalMonths.of(n).isOk());
      }),
    );
  });
  it("まとめ払い積立の間隔・年 ⇔ ReserveSchedule.of", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 62 }),
        fc.integer({ min: 1, max: 12 }),
        fc.oneof(fc.constant(null), fc.integer({ min: 1898, max: 10001 })),
        (n, m, y) => {
          const contractOk = UpdateRecurringCostsRequest.safeParse({
            recurringCosts: [
              {
                id: null,
                name: "テスト",
                costGroup: "other",
                chargeDay: 15,
                archived: false,
                kind: "annual_reserve",
                chargeAmount: 1000,
                intervalMonths: n,
                renewalMonth: m,
                renewalYear: y,
              },
            ],
          }).success;
          const domainOk = IntervalMonths.of(n)
            .andThen((im) =>
              Month.of(m).andThen((rm) =>
                (y === null ? Month.of(m).map(() => null) : Year.of(y)).andThen((ry) =>
                  ReserveSchedule.of({ intervalMonths: im, renewalMonth: rm, renewalYear: ry }),
                ),
              ),
            )
            .isOk();
          expect(contractOk).toBe(domainOk);
        },
      ),
    );
  });
  it("plainMonth ⇔ PlainMonth.from", () => {
    fc.assert(
      fc.property(
        fc.oneof(integers, fc.integer({ min: 1898, max: 10001 })),
        fc.integer({ min: 0, max: 13 }),
        (y, m) => {
          const parsed = plainMonth.safeParse({ year: y, month: m }).success;
          const domainOk = Month.of(m)
            .andThen((mm) => PlainMonth.from(y, mm))
            .isOk();
          expect(parsed).toBe(domainOk);
        },
      ),
    );
  });
});

describe("そのほかの値", () => {
  it("ratioBp ⇔ RatioBp.of、entityId ⇔ Id.of", () => {
    fc.assert(
      fc.property(numbers, (n) => {
        expect(ratioBp.safeParse(n).success).toBe(RatioBp.of(n).isOk());
        expect(entityId.safeParse(n).success).toBe(Id.of(n).isOk());
      }),
    );
  });
  it("name が受け付けた名前は、NonEmptyText.of で必ず作れる", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 60 }), (s) => {
        const parsed = name.safeParse(s);
        if (parsed.success) {
          expect(NonEmptyText.of(parsed.data).isOk()).toBe(true);
        }
      }),
    );
  });
});
