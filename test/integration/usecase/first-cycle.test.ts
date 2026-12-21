// 初回セットアップ 5 問目の初期値に使う、初回サイクルの今日・目安日・日数（要件 §5.9、domain-design §7.1）。
// 目安日の計算そのものはドメインの単体テストで確かめているので、ここでは時計の時刻から JST の今日を取り、
// setUp と同じ給料日・N の初期値で目安日と日数を返すかを見る

import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import { getFirstCycle } from "../../../src/usecase/setup/first-cycle";
import { jst, testClock } from "../deps";

const date = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return PlainDate.of(y ?? 0, m ?? 0, d ?? 0).unwrap();
};

const firstCycle = (now: string, payday: number) =>
  getFirstCycle({ clock: testClock(jst(now)) }, DayOfMonth.of(payday).unwrap());

describe("getFirstCycle", () => {
  it.each([
    {
      now: "2026-12-10T09:00",
      payday: 25,
      today: "2026-12-10",
      target: "2026-12-28",
      days: 18,
      weekdays: 12,
      label: "給料日の前",
    },
    {
      now: "2026-12-11T00:30",
      payday: 25,
      today: "2026-12-11",
      target: "2026-12-28",
      days: 17,
      weekdays: 11,
      label: "UTC では前日（12/10 15:30）の時刻",
    },
    {
      now: "2026-12-25T09:00",
      payday: 25,
      today: "2026-12-25",
      target: "2027-01-28",
      days: 34,
      weekdays: 22,
      label: "給料日の当日は、翌月の給料日から数える",
    },
    {
      now: "2026-12-26T09:00",
      payday: 25,
      today: "2026-12-26",
      target: "2027-01-28",
      days: 33,
      weekdays: 21,
      label: "12 月から翌年 1 月をまたぐ",
    },
    {
      now: "2027-02-10T09:00",
      payday: 31,
      today: "2027-02-10",
      target: "2027-03-03",
      days: 21,
      weekdays: 13,
      label: "31 日給料日の 2 月は月末（28 日）に丸める",
    },
    {
      now: "2027-01-31T09:00",
      payday: 31,
      today: "2027-01-31",
      target: "2027-03-03",
      days: 31,
      weekdays: 20,
      label: "31 日給料日の当日は、翌月の月末から数える",
    },
    {
      now: "2028-01-31T09:00",
      payday: 31,
      today: "2028-01-31",
      target: "2028-03-03",
      days: 32,
      // 2028 年の祝日はまだ表にないので、土日だけを除いて数える
      weekdays: 24,
      label: "うるう年の 2 月は 29 日に丸める",
    },
  ])(
    "$now・給料日 $payday 日：今日 $today、目安日 $target、$days 日・平日 $weekdays 日（$label）",
    ({ now, payday, today, target, days, weekdays }) => {
      expect(firstCycle(now, payday)).toEqual(
        Result.ok({ today: date(today), settlementTargetDate: date(target), days, weekdays }),
      );
    },
  );

  it("目安日が暦の範囲（9999-12-31）を超えると CalendarOutOfRange", () => {
    expect(firstCycle("9999-12-26T09:00", 25)).toEqual(Result.err({ type: "CalendarOutOfRange" }));
  });
});
