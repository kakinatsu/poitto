// ダッシュボード（要件 §5.1）。計算式はドメインの単体テスト（例1・例2）で確かめているので、
// ここでは DB の集計（サイクル・支払方法・カテゴリ・暦日）が計算の入力に正しく渡るかを見る

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import type { CategoryInput } from "../../../src/domain/category/category";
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

const category = (
  name: string,
  kind: "debit" | "external",
  limit: number | null,
  dailyCap: boolean,
  archived = false,
): CategoryInput => ({
  id: null,
  name: NonEmptyText.of(name).unwrap(),
  defaultPaymentKind: kind,
  cycleLimit: limit === null ? null : Yen.input.nonNegative(limit).unwrap(),
  countsTowardDailyCap: dailyCap,
  archived,
});

/** 要件 §5.9 の例：12/10 に始め、月枠 50,000・残高 20,000、給料日 25 日 */
const setUpDeps = async () => {
  const deps = buildDeps(jst("2026-12-10T08:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: Yen.input.nonNegative(250_000).unwrap(),
    variableBudget: Yen.input.nonNegative(50_000).unwrap(),
    debitOpeningBalance: Yen.input.nonNegative(20_000).unwrap(),
  });
  await updateCategories(deps, [
    category("食費", "debit", null, true),
    category("昼ごはん", "debit", 10_000, false),
    category("交通", "external", 3_000, false),
    category("旧", "debit", 5_000, false, true),
  ]);
  return deps;
};

const record = (
  deps: Awaited<ReturnType<typeof setUpDeps>>,
  categoryId: number,
  amount: number,
  occurredOn: PlainDate | null = null,
) =>
  recordExpense(deps, {
    amount: yen(amount),
    categoryId: Id.of<"Category">(categoryId).unwrap(),
    paymentKind: null,
    occurredOn,
    memo: null,
    source: "web",
  });

describe("getDashboard（要件 §5.1）", () => {
  it("セットアップ直後：実質あと使える額は今の残高（要件 §5.9 の例の 20,000）", async () => {
    const deps = await setUpDeps();
    const r = (await getDashboard(deps)).unwrap();
    expect(r.today).toBe(date(2026, 12, 10));
    expect(r.cycleStartedOn).toBe(date(2026, 12, 10));
    // 12/10 より後の最初の給料日 12/25 ＋ 3 日
    expect(r.settlementTargetDate).toBe(date(2026, 12, 28));
    expect(r.externalPaymentLabel).toBe("Suica");
    expect(r.dailyCapAmount).toBeNull();
    // 個別枠は、使っているカテゴリで枠のあるものだけ
    expect(r.categoryLimits).toEqual([
      { id: 2, cycleLimit: 10_000 },
      { id: 3, cycleLimit: 3_000 },
    ]);
    expect(r.view).toEqual({
      spendableRemaining: 20_000,
      debitTheoreticalBalance: 20_000,
      externalTotal: 0,
      categoryRemaining: [
        { categoryId: 2, remaining: 10_000, over: false },
        { categoryId: 3, remaining: 3_000, over: false },
      ],
      dailyCap: null,
      pace: { kind: "on_track", daysLeft: 18, perDay: 1_111 },
    });
  });

  it("支出を 1 件記録すると、実質あと使える額が減る（段階 3 の縦串の目安）", async () => {
    const deps = await setUpDeps();
    await record(deps, 1, 1_200);
    const r = (await getDashboard(deps)).unwrap();
    expect(r.view.spendableRemaining).toBe(18_800);
    expect(r.view.debitTheoreticalBalance).toBe(18_800);
  });

  it("支払方法・カテゴリ・途中補充ごとに集計し、外部払いは理論残高から引かない", async () => {
    const deps = await setUpDeps();
    deps.clock.set(jst("2026-12-15T12:00"));
    await record(deps, 2, 11_000); // 昼ごはん（デビット）。枠 10,000 を超える
    await record(deps, 3, 2_500); // 交通（外部払い）
    await env.DB.prepare(
      "INSERT INTO debit_top_ups (cycle_id, occurred_on, amount, created_at, updated_at) VALUES (1, '2026-12-12', 10000, 'x', 'x')",
    ).run();
    const r = (await getDashboard(deps)).unwrap();
    expect(r.view.debitTheoreticalBalance).toBe(20_000 + 10_000 - 11_000);
    expect(r.view.externalTotal).toBe(2_500);
    expect(r.view.spendableRemaining).toBe(20_000 - 11_000 - 2_500);
    expect(r.view.categoryRemaining).toEqual([
      { categoryId: 2, remaining: -1_000, over: true },
      { categoryId: 3, remaining: 500, over: false },
    ]);
  });

  it("1日キャップは、対象カテゴリの今日と今週（月〜日）の支出を、発生日で数える", async () => {
    const deps = await setUpDeps();
    await env.DB.prepare("UPDATE settings SET daily_cap_amount = 1000").run();
    deps.clock.set(jst("2026-12-16T20:00")); // 水曜日。今週は 12/14〜12/20
    await record(deps, 1, 300, date(2026, 12, 13)); // 先週（日曜日）
    await record(deps, 1, 400, date(2026, 12, 14)); // 今週の月曜日
    await record(deps, 1, 500); // 今日
    await record(deps, 2, 900); // 対象外のカテゴリ
    const r = (await getDashboard(deps)).unwrap();
    expect(r.dailyCapAmount).toBe(1_000);
    expect(r.view.dailyCap).toEqual({ todayRemaining: 500, weekRemaining: 7_000 - 400 - 500 });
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
