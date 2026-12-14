import fc from "fast-check";
import { expect, it } from "vitest";
import { DayOfMonth } from "../calendar/payday";
import { PlainDate } from "../calendar/plain-date";
import { Id } from "../ids";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import {
  annualReserveBalance,
  type ConfirmedCostLine,
  chargedCostTotal,
  pendingCostTotal,
} from "./charge-period";

const y = (n: number) => Yen.input.nonNegative(n).unwrap();
const id = Id.of<"RecurringCost">(1).unwrap();
const day = (m: number, d: number) => PlainDate.of(2026, m, d).unwrap();
const source = {
  id,
  kind: "fixed" as const,
  costGroup: "living" as const,
  chargeDay: DayOfMonth.of(31).unwrap(),
};
const monthly: ConfirmedCostLine = {
  state: "confirmed",
  source,
  amount: y(70),
  name: NonEmptyText.of("家賃").unwrap(),
  edited: false,
};
const annual: ConfirmedCostLine = {
  ...monthly,
  amount: y(5),
  source: {
    ...source,
    kind: "annual_reserve",
    renewalMonth: 2,
    annualAmount: Yen.input.positive(100).unwrap(),
  },
};
const adhoc: ConfirmedCostLine = { ...monthly, source: "adhoc", amount: y(10) };
it("月末補正と複数回、分割した区間の和と年額", () =>
  fc.assert(
    fc.property(fc.nat(88), fc.nat(1000), (offset, contribution) => {
      const start = day(1, 1),
        to = day(3, 31);
      const split = PlainDate.addDays(start, offset).unwrap(),
        after = PlainDate.addDays(split, 1).unwrap();
      const rows = [monthly, { ...annual, amount: y(contribution) }];
      expect(chargedCostTotal([...rows, adhoc], { from: start, to })).toBe(320);
      expect(
        chargedCostTotal(rows, { from: start, to: split }) +
          chargedCostTotal([...rows, adhoc], { from: after, to }),
      ).toBe(320);
      const pending = { from: day(2, 1), to: day(2, 28) };
      expect(pendingCostTotal([...rows, adhoc], pending)).toBe(70);
      expect(pendingCostTotal(rows, { from: after, to: split })).toBe(0);
    }),
  ));
it("更新日以前を除き、更新直後は今回の額だけ", () =>
  fc.assert(
    fc.property(fc.nat(1000), (amount) => {
      const history = new Map([
        [
          id,
          [
            { settledOn: day(2, 27), amount: y(amount) },
            { settledOn: day(2, 28), amount: y(17) },
            { settledOn: day(3, 2), amount: y(9) },
          ],
        ],
      ]);
      expect(annualReserveBalance([monthly, adhoc, annual], history, day(3, 1))).toBe(5);
      expect(annualReserveBalance([annual], history, day(3, 4))).toBe(14);
    }),
  ));
