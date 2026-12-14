import fc from "fast-check";
import { expect, it } from "vitest";
import { isWeekday } from "../calendar/holidays";
import { PlainDate } from "../calendar/plain-date";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { buildDashboard, cycleBudgetBox, weekAllowance } from "./box-dashboard";

const from = PlainDate.of(2026, 9, 14).unwrap();
const day = (n: number) => PlainDate.addDays(from, n).unwrap();
const y = (n: number) => Yen.bounded(n).unwrap();
const id = Id.of<"BudgetBox">(1).unwrap(),
  other = Id.of<"BudgetBox">(2).unwrap();
const name = NonEmptyText.of("昼").unwrap();
it("平日数と期間型の額、半開区間", () =>
  fc.assert(
    fc.property(fc.nat(30), fc.nat(5000), (n, amount) => {
      const box = cycleBudgetBox(
        { id, name, kind: "weekday", dailyAmount: y(amount) },
        from,
        day(n),
      );
      expect(box.cycleAmount).toBe(
        Array.from({ length: n }, (_, i) => Number(isWeekday(day(i)))).reduce((a, b) => a + b, 0) *
          amount,
      );
      expect(
        cycleBudgetBox({ id, name, kind: "period", cycleAmount: y(amount) }, from, day(n)),
      ).toEqual({ budgetBoxId: id, kind: "period", cycleAmount: amount });
    }),
  ));
it("週の額は週途中と期限超過、負額の切り捨てを扱う", () =>
  fc.assert(
    fc.property(
      fc.integer({ min: -10000, max: 10000 }),
      fc.nat(6),
      fc.integer({ min: -2, max: 40 }),
      (money, offset, left) => {
        const result = weekAllowance(Yen.of(money).unwrap(), day(offset), day(offset + left));
        expect(result).toBe(
          left <= 0 ? money : Math.floor((money * Math.min(left, 7 - offset)) / left),
        );
      },
    ),
  ));
it("一方の枠だけの支出はもう一方に影響しない", () =>
  fc.assert(
    fc.property(fc.nat(1000), fc.nat(15), (amount, n) => {
      const boxes = [
        { kind: "weekday" as const, dailyAmount: y(600), cycleAmount: y(1200), budgetBoxId: id },
        { kind: "period" as const, cycleAmount: y(21000), budgetBoxId: other },
      ];
      const input = {
        cycle: { boxes },
        cycleStart: day(2),
        today: day(n + 2),
        settlementTargetDate: day(16),
      };
      const base = buildDashboard({ ...input, usage: new Map() });
      const r = buildDashboard({
        ...input,
        usage: new Map([
          [other, { cycleTotal: y(amount), todayTotal: y(amount), sinceWeekStartTotal: y(amount) }],
        ]),
      });
      expect(r.boxes[0]).toEqual(base.boxes[0]);
      expect(r.boxes[0]).toMatchObject({
        today: isWeekday(input.today)
          ? { kind: "weekday", remaining: 600 }
          : { kind: "not_weekday" },
      });
      expect(r.boxes[1]).toMatchObject({ cycleRemaining: 21000 - amount });
      expect(r.settlementDue).toBe(n >= 14);
    }),
  ));
