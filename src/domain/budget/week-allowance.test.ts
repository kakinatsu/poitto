import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { type LinearYen, Yen } from "../money/yen";
import { weekAllowance } from "./week-allowance";

const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const linear = (n: number): LinearYen => Yen.linear([Yen.signedBounded(n).unwrap()], []);
const MONDAY = date(2026, 12, 14);
const add = (d: PlainDate, n: number) => PlainDate.addDays(d, n).unwrap();

describe("weekAllowance（期間型の枠の今週の枠。要件 §6）", () => {
  it("例：月曜日の週初めにサイクルの残り 21,000 円、目安日まで 21 日なら 7,000 円", () => {
    expect(weekAllowance(linear(21_000), MONDAY, add(MONDAY, 21))).toBe(7_000);
  });

  it("サイクルの開始日が週の途中（水曜日）なら、日曜日までの 5 日分", () => {
    expect(weekAllowance(linear(20_000), add(MONDAY, 2), add(MONDAY, 22))).toBe(5_000);
  });

  it("目安日が今週の中なら、残り全部。目安日を過ぎた週も残り全部", () => {
    expect(weekAllowance(linear(9_999), MONDAY, add(MONDAY, 3))).toBe(9_999);
    expect(weekAllowance(linear(9_999), MONDAY, MONDAY)).toBe(9_999);
    expect(weekAllowance(linear(-500), MONDAY, add(MONDAY, -2))).toBe(-500);
  });

  it("1 円未満は切り捨てる", () => {
    expect(weekAllowance(linear(10_000), MONDAY, add(MONDAY, 30))).toBe(2_333);
  });

  const arbStart = fc.nat(3650).map((n) => add(date(2020, 1, 1), n));

  it("remaining ≧ 0 なら 0 ≦ 結果 ≦ remaining", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: Yen.totalLimit }),
        arbStart,
        fc.integer({ min: -10, max: 60 }),
        (r, ws, n) => {
          const result = weekAllowance(linear(r), ws, add(ws, n));
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThanOrEqual(r);
        },
      ),
    );
  });

  it("各週に今週の枠をちょうど使い切ると、サイクル内の各週の枠の和がサイクルの額と一致する", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        arbStart,
        fc.integer({ min: 1, max: 62 }),
        (amount, start, n) => {
          const target = add(start, n);
          // 週初め：サイクルの開始日と、それより後で目安日より前の各月曜日（62 日なら 10 週で足りる）
          const mondays = Array.from({ length: 10 }, (_, k) =>
            add(PlainDate.weekStart(start), 7 * (k + 1)),
          );
          const weekStarts = [start, ...mondays.filter((m) => m < target)];
          // 各週の枠を、その週にちょうど使い切る
          const spent = weekStarts.reduce(
            (total, ws) => total + weekAllowance(linear(amount - total), ws, target),
            0,
          );
          expect(spent).toBe(amount);
        },
      ),
    );
  });
});
