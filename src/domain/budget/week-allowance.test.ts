import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { type BoundedYen, type LinearYen, Yen } from "../money/yen";
import { weekAllowance, weekAllowanceChange } from "./week-allowance";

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

describe("weekAllowanceChange（今週の枠の増減。Issue #203 の計算例）", () => {
  const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
  const feb = (d: number) => date(2027, 2, d);
  const MAR_1 = date(2027, 3, 1);
  const change = (
    amount: number,
    spentBefore: number,
    weekStart: PlainDate,
    cycleStart = feb(1),
    target = MAR_1,
  ) =>
    weekAllowanceChange(
      weekAllowance(linear(amount - spentBefore), weekStart, target),
      yen(amount),
      { cycleStart, weekStart, target },
    );

  it.each([
    ["例 1：最初の週", 0, 1, 0],
    ["例 2：1 週目に 4,000円", 4_000, 8, 1_000],
    ["例 3：1 週目に 10,000円", 10_000, 8, -1_000],
    ["例 4：1 週目に 7,000円", 7_000, 8, 0],
    ["例 5：2 週続けて 4,000円", 8_000, 15, 3_000],
    ["例 6：1 週目に 4,000円と昼ごはんの超過 700円", 4_700, 8, 766],
  ])("%s", (_, spent, day, expected) => {
    expect(change(28_000, spent, feb(day))).toBe(expected);
  });

  it("例 7：週の途中で始めたサイクルは、最初の週を 5 日分として割る", () => {
    expect(change(26_000, 0, feb(3), feb(3))).toBe(0);
    expect(change(26_000, 2_000, feb(8), feb(3))).toBe(1_000);
  });

  it("目安日が週の途中なら、目安日の前日までの日数で割った枠と比べる", () => {
    // 2/1〜2/10 の 10 日間。2/8 の週は 3 日分の 3,000円。1 週目を 6,000円に抑えると残りは 4,000円
    expect(change(10_000, 6_000, feb(8), feb(1), feb(11))).toBe(1_000);
  });

  it("目安日を過ぎた週と、目安日がサイクルの開始日以前のときは null", () => {
    expect(change(28_000, 0, MAR_1)).toBeNull();
    expect(change(28_000, 0, add(MAR_1, 7))).toBeNull();
    expect(change(28_000, 0, feb(1), MAR_1)).toBeNull();
  });

  it("最初の週は必ず 0 円。前の週までの支出を増やすと、増減は大きくならない", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.nat(6).map((n) => add(feb(1), n)),
        fc.integer({ min: 1, max: 62 }),
        fc.nat(10_000_000),
        fc.nat(10_000_000),
        (amount, start, n, a, b) => {
          const target = add(start, n);
          expect(change(amount, 0, start, start, target)).toBe(0);
          const nextWeek = add(PlainDate.weekStart(start), 7);
          const less = change(amount, Math.min(a, b), nextWeek, start, target);
          const more = change(amount, Math.max(a, b), nextWeek, start, target);
          expect(less === null).toBe(nextWeek >= target);
          expect(Number(more)).toBeLessThanOrEqual(Number(less));
        },
      ),
    );
  });
});
