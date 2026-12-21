import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { Instant } from "../calendar/instant";
import { DayOfMonth } from "../calendar/payday";
import { Yen } from "../money/yen";
import { NonEmptyText } from "../non-empty-text";
import { initialSetup, type SetUpAnswers } from "./settings";

const yen = (n: number) => Yen.bounded(n).unwrap();
const text = (s: string) => NonEmptyText.of(s).unwrap();

// 2026-12-10（木）09:00 JST。次回給料日は 12/25、目安日は 12/28。
// 12/10〜12/27 の平日は 12 日（12/10, 11, 14..18, 21..25）
const now = Instant.of(Date.parse("2026-12-10T00:00:00.000Z")).unwrap();
const answers: SetUpAnswers = {
  payday: DayOfMonth.of(25).unwrap(),
  defaultSalary: yen(250_000),
  lunchDailyAmount: yen(600),
  otherCycleAmount: yen(38_000),
  firstCycleOtherAmount: yen(20_000),
  firstCycleLunchWeekdays: null,
  balances: {
    main: yen(30_000),
    debit: yen(20_000),
    suica: yen(0),
    paypay: yen(0),
    cash: yen(0),
    cards: [{ name: text("Aカード"), unpaid: yen(60_000) }],
  },
};

describe("initialSetup（要件 §5.9）", () => {
  it("既定値（目安日まで 3 日・全額貯金・通知なし）と初期枠 2 件・カード・正味残高を作る", () => {
    expect(initialSetup(answers, now)).toEqual(
      Result.ok({
        settings: {
          payday: 25,
          reminderOffsetDays: 3,
          defaultSalary: 250_000,
          pushEnabled: false,
          shortcutDefaultCategoryId: null,
          sweepRule: { kind: "savings_only" },
        },
        budgetBoxes: {
          lunch: { name: "昼ごはん", dailyAmount: 600 },
          other: { name: "それ以外", cycleAmount: 38_000 },
        },
        cards: ["Aカード"],
        cycle: {
          startedAt: now,
          openingNetBalance: -10_000,
          lunchCycleAmount: 7_200,
          otherCycleAmount: 20_000,
        },
      }),
    );
  });

  it("5 問目の額を初回サイクルのそれ以外の額にする（マスタの額とは別に持つ）", () => {
    const setup = initialSetup(
      {
        ...answers,
        balances: {
          main: yen(100_000),
          debit: yen(20_000),
          suica: yen(2_000),
          paypay: yen(1_000),
          cash: yen(3_000),
          cards: [],
        },
      },
      now,
    ).unwrap();
    expect(setup.cards).toEqual([]);
    expect(setup.cycle.openingNetBalance).toBe(126_000);
    expect(setup.cycle.otherCycleAmount).toBe(20_000);
    expect(setup.budgetBoxes.other.cycleAmount).toBe(38_000);
  });

  it("合意した平日の数があれば、登録の時点の数で数え直さずに、1 日の額 × その数にする", () => {
    // 12/10 の平日の数（12 日）なら 7,200 円になるが、画面で見て合意した 11 日分（6,600 円）にする
    const setup = initialSetup({ ...answers, firstCycleLunchWeekdays: 11 }, now).unwrap();
    expect(setup.cycle.lunchCycleAmount).toBe(6_600);
    expect(setup.budgetBoxes.lunch.dailyAmount).toBe(600);
    expect(
      initialSetup({ ...answers, firstCycleLunchWeekdays: 0 }, now).unwrap().cycle,
    ).toMatchObject({ lunchCycleAmount: 0 });
  });

  it("1 日の額が大きく、積が入力の上限（1 億円）を超えても登録でき、合計の上限（1 兆円）を超えたら AboveTotalLimit", () => {
    // 8,400,000 × 12 = 100,800,000 円。入力の上限は超えるが、合計の上限の内側
    const big = { ...answers, lunchDailyAmount: yen(8_400_000) };
    expect(initialSetup({ ...big, firstCycleLunchWeekdays: 12 }, now).unwrap().cycle).toMatchObject(
      { lunchCycleAmount: 100_800_000 },
    );
    expect(
      initialSetup({ ...big, firstCycleLunchWeekdays: null }, now).unwrap().cycle,
    ).toMatchObject({ lunchCycleAmount: 100_800_000 });
    expect(
      initialSetup(
        { ...answers, lunchDailyAmount: yen(100_000_000), firstCycleLunchWeekdays: 10_001 },
        now,
      ),
    ).toEqual(Result.err({ type: "AboveTotalLimit" }));
  });

  it("目安日が暦の上限を超えるときは CalendarOutOfRange、金額合計が 1兆円を超えるときは AboveTotalLimit", () => {
    const endOfCalendar = Instant.of(Date.parse("9999-12-26T00:00:00.000Z")).unwrap();
    expect(initialSetup(answers, endOfCalendar)).toEqual(
      Result.err({ type: "CalendarOutOfRange" }),
    );
    expect(initialSetup({ ...answers, lunchDailyAmount: yen(Yen.totalLimit) }, now)).toEqual(
      Result.err({ type: "AboveTotalLimit" }),
    );
    expect(
      initialSetup(
        {
          ...answers,
          balances: { ...answers.balances, main: yen(Yen.totalLimit), debit: yen(1) },
        },
        now,
      ),
    ).toEqual(Result.err({ type: "AboveTotalLimit" }));
    expect(
      initialSetup(
        {
          ...answers,
          balances: {
            ...answers.balances,
            cards: [
              { name: text("A"), unpaid: yen(Yen.totalLimit) },
              { name: text("B"), unpaid: yen(1) },
            ],
          },
        },
        now,
      ),
    ).toEqual(Result.err({ type: "AboveTotalLimit" }));
  });
});
