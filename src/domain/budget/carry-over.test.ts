import { describe, expect, it } from "vitest";
import { PlainDate } from "../calendar/plain-date";
import { type BoundedYen, Yen } from "../money/yen";
import { carryOver, settleDay } from "./carry-over";

const yen = (n: number): BoundedYen => Yen.bounded(n).unwrap();
const date = (y: number, m: number, d: number): PlainDate => PlainDate.of(y, m, d).unwrap();
const feb = (d: number) => date(2027, 2, d);

describe("settleDay：支出は その日の分 → 貯めた分 → 超過 の順に当てる", () => {
  const settle = (carried: number, granted: number, spent: number) =>
    settleDay(yen(carried), { date: feb(1), granted: yen(granted), spent: yen(spent) });

  it.each([
    ["その日の分に収まる", 750, 600, 450, { left: 150, carriedOver: 750, overflow: 0 }],
    ["ちょうど使い切る", 750, 600, 600, { left: 0, carriedOver: 750, overflow: 0 }],
    ["貯めた分も使う", 750, 600, 1_200, { left: 0, carriedOver: 150, overflow: 0 }],
    ["貯めた分をちょうど使い切る", 150, 600, 750, { left: 0, carriedOver: 0, overflow: 0 }],
    ["貯めた分でも足りない", 150, 600, 900, { left: 0, carriedOver: 0, overflow: 150 }],
    ["その日の分がない", 100, 0, 300, { left: 0, carriedOver: 0, overflow: 200 }],
  ])("%s", (_, carried, granted, spent, expected) => {
    expect(settle(carried, granted, spent)).toEqual(expected);
  });
});

describe("carryOver（2027-02-01（月）開始、昼ごはん 600円/日）", () => {
  const run = (today: PlainDate, spent: readonly (readonly [PlainDate, number])[]) =>
    carryOver({
      dailyAmount: yen(600),
      pastDays: Array.from({ length: today - feb(1) }, (_, i) =>
        PlainDate.addDays(feb(1), i).unwrap(),
      ),
      today,
      weekStart: PlainDate.weekStart(today),
      spentByDate: new Map(spent.map(([d, n]) => [d, yen(n)])),
    });

  it("サイクルの開始日には、貯めた分が 0 円。今日の余りは貯めた分に入れない", () => {
    expect(run(feb(1), [[feb(1), 450]])).toEqual({
      today: { left: 150, carriedOver: 0, overflow: 0 },
      overflowBeforeWeek: 0,
      overflowSinceWeekStart: 0,
    });
  });

  it("平日の祝日（2/11）と土日には、1日の目安額が付かない", () => {
    // 2/1〜2/10 の平日は 8 日
    expect(run(feb(11), []).today).toEqual({ left: 0, carriedOver: 4_800, overflow: 0 });
    // 2/12 は平日。前日の祝日の分は貯まっていない
    expect(run(feb(12), []).today).toEqual({ left: 600, carriedOver: 4_800, overflow: 0 });
  });

  it("超過は、週初めより前と、週初めから今日までに分ける。後の余りで埋め戻さない", () => {
    const spent = [
      [feb(1), 700], // 超過 100
      [feb(7), 2_410], // 日曜。平日 4 日分の 2,400 を使って、超過 10
      [feb(8), 601], // 月曜（週初め）。超過 1
      [feb(10), 1_500], // 火曜の 600 も使って、超過 300
      [feb(12), 5_000], // 今日。超過 4,400
    ] as const;
    expect(run(feb(12), spent)).toEqual({
      today: { left: 0, carriedOver: 0, overflow: 4_400 },
      overflowBeforeWeek: 110,
      overflowSinceWeekStart: 4_701,
    });
  });
});
