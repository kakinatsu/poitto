// ダッシュボード（要件 §5.1）。計算式はドメインの単体テスト（例1・例2）で確かめているので、
// ここでは DB の集計（サイクル・支払方法・カテゴリ・暦日）が計算の入力に正しく渡るかを見る

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import type { CategoryInput } from "../../../src/domain/category/category";
import { spentAmount } from "../../../src/domain/expense/spent-amount";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { updateCategories } from "../../../src/usecase/category/categories";
import { getDashboard } from "../../../src/usecase/dashboard/get-dashboard";
import { recordExpense } from "../../../src/usecase/expense/record-expense";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const date = (y: number, m: number, d: number) => PlainDate.of(y, m, d).unwrap();
const yen = (n: number) => Yen.input.positive(n).unwrap();
const nonNeg = (n: number) => Yen.input.nonNegative(n).unwrap();

const category = (name: string, boxId: number, archived = false): CategoryInput => ({
  id: null,
  name: NonEmptyText.of(name).unwrap(),
  budgetBoxId: Id.of<"BudgetBox">(boxId).unwrap(),
  archived,
});

/** 12/10 に始め、昼ごはん 600円/日（12/10〜12/24 の平日 11 日 = 6,600円）、それ以外 20,000円、給料日 25 日 */
const setUpDeps = async () => {
  const deps = buildDeps(jst("2026-12-10T08:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: nonNeg(250_000),
    lunchDailyAmount: nonNeg(600),
    otherCycleAmount: nonNeg(30_000),
    firstCycleOtherAmount: nonNeg(20_000),
    balances: {
      main: nonNeg(100_000),
      debit: nonNeg(20_000),
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [],
    },
  });
  await updateCategories(deps, [
    category("昼ごはん", 1),
    category("食費", 2),
    category("旧", 2, true),
  ]);
  return deps;
};

const record = (
  deps: Awaited<ReturnType<typeof setUpDeps>>,
  categoryId: number,
  amount: number,
  occurredOn: PlainDate | null = null,
  pointsUsed = 0,
  fromSavings = false,
) =>
  recordExpense(deps, {
    spent: spentAmount(nonNeg(amount), nonNeg(pointsUsed)).unwrap(),
    categoryId: Id.of<"Category">(categoryId).unwrap(),
    occurredOn,
    memo: null,
    fromSavings,
    source: "web",
  });

describe("getDashboard（要件 §5.1・§6）", () => {
  it("セットアップ直後：平日型・期間型の各枠と精算目安日を返す", async () => {
    const deps = await setUpDeps();
    const r = (await getDashboard(deps)).unwrap();
    expect(r.today).toBe(date(2026, 12, 10));
    expect(r.cycleStartedOn).toBe(date(2026, 12, 10));
    expect(r.settlementTargetDate).toBe(date(2026, 12, 28));
    expect(r.budgetBoxes.map((b) => b.name)).toEqual(["昼ごはん", "それ以外"]);
    expect(r.view).toEqual({
      boxes: [
        {
          kind: "weekday",
          budgetBoxId: 1,
          dailyAmount: 600,
          cycleAmount: 7_200,
          today: { kind: "weekday", remaining: 600 },
          carriedOver: 0,
          overflowToday: null,
        },
        {
          kind: "period",
          budgetBoxId: 2,
          cycleAmount: 20_000,
          weekAllowance: 4_444,
          weekAllowanceChange: 0,
          weekRemaining: 4_444,
          cycleRemaining: 20_000,
          overflowReceived: 0,
          // 20,000 ÷ 18 日
          dailyGuide: 1_111,
        },
      ],
      settlementDue: false,
    });
  });

  it("支出を 1 件記録すると（ポイント払いを除いて）対象枠の残りが減り、土日は平日枠が not_weekday になる", async () => {
    const deps = await setUpDeps();
    await record(deps, 1, 400, null, 200); // 昼ごはん：現金400＋ポイント200 → 減るのは400円
    await record(deps, 2, 1_200); // それ以外：1,200円
    deps.clock.set(jst("2026-12-12T12:00")); // 土曜日
    const r = (await getDashboard(deps)).unwrap();
    expect(r.view.boxes[0]).toEqual({
      kind: "weekday",
      budgetBoxId: 1,
      dailyAmount: 600,
      cycleAmount: 7_200,
      today: { kind: "not_weekday" },
      // 12/10 の余り 200 と、12/11 の 600
      carriedOver: 800,
      overflowToday: null,
    });
    expect(r.view.boxes[1]).toEqual({
      kind: "period",
      budgetBoxId: 2,
      cycleAmount: 20_000,
      weekAllowance: 4_444,
      weekAllowanceChange: 0,
      weekRemaining: 3_244,
      cycleRemaining: 18_800,
      overflowReceived: 0,
      // 18,800 ÷ 16 日
      dailyGuide: 1_175,
    });
    expect(yen(1).valueOf()).toBe(1);
  });

  it("週をまたぐと前週の残りや使いすぎを繰り越さず今週の配分から数える", async () => {
    const deps = await setUpDeps();
    deps.clock.set(jst("2026-12-16T20:00")); // 水曜日。今週は 12/14〜12/20
    await record(deps, 2, 10_000, date(2026, 12, 13)); // 前週
    await record(deps, 2, 500, date(2026, 12, 14)); // 今週月曜
    const r = (await getDashboard(deps)).unwrap();
    expect(r.view.boxes[1]).toMatchObject({
      cycleRemaining: 9_500,
      // 前週に使いすぎた分だけ、均等割り floor(20,000 × 7 ÷ 18) から減る
      weekAllowance: 5_000,
      weekAllowanceChange: -2_777,
    });
  });

  it("昼ごはんの余りと超過を、発生日ごとの支出からサイクルの開始日にさかのぼって計算する", async () => {
    const deps = await setUpDeps();
    deps.clock.set(jst("2026-12-15T20:00")); // 火曜日
    await record(deps, 1, 300, date(2026, 12, 10)); // 余り 300
    await record(deps, 1, 500, date(2026, 12, 11)); // 同じ日の 2 件は合わせて 1,000。貯めた分は 0 になり、超過 100
    await record(deps, 1, 500, date(2026, 12, 11));
    await record(deps, 1, 450, date(2026, 12, 14)); // 余り 150
    const recorded = (await record(deps, 1, 900)).unwrap(); // 今日。貯めた 150 も使い、超過 150
    const r = (await getDashboard(deps)).unwrap();
    expect(r.view.boxes).toMatchObject([
      {
        today: { kind: "weekday", remaining: 0 },
        carriedOver: 0,
        overflowToday: { budgetBoxId: 2, amount: 150 },
      },
      { cycleRemaining: 19_750, overflowReceived: 250 },
    ]);
    expect(recorded.boxes).toEqual(r.view.boxes);
  });

  it("セットアップ前は NotSetUp", async () => {
    const deps = buildDeps(jst("2026-12-10T08:00"));
    expect(await getDashboard(deps)).toEqual(Result.err({ type: "NotSetUp" }));
  });

  it("精算目安日が暦の範囲を超えるときだけ CalendarOutOfRange（9999 年 12 月の給料日の後に始めたサイクル）", async () => {
    const deps = await setUpDeps();
    await env.DB.prepare("UPDATE cycles SET started_at = '9999-12-26T00:00:00.000Z'").run();
    expect(await getDashboard(deps)).toEqual(Result.err({ type: "CalendarOutOfRange" }));
  });
});
