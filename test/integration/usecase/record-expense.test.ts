// 支出の記録（要件 §5.2）と、合計の上限による記録時の拒否（要件 §6 合計の上限、domain-design §8）

import { env } from "cloudflare:workers";
import { Result } from "better-result";
import { describe, expect, it } from "vitest";
import { DayOfMonth } from "../../../src/domain/calendar/payday";
import { PlainDate } from "../../../src/domain/calendar/plain-date";
import { spentAmount } from "../../../src/domain/expense/spent-amount";
import { Id } from "../../../src/domain/ids";
import { Yen } from "../../../src/domain/money/yen";
import { NonEmptyText } from "../../../src/domain/non-empty-text";
import { updateCategories } from "../../../src/usecase/category/categories";
import {
  deleteExpense,
  editExpense,
  listExpenses,
} from "../../../src/usecase/expense/manage-records";
import {
  type RecordExpenseInput,
  recordExpense,
} from "../../../src/usecase/expense/record-expense";
import { requireSetup } from "../../../src/usecase/setup/require-setup";
import { setUp } from "../../../src/usecase/setup/set-up";
import { buildDeps, jst, useFreshDatabase } from "../deps";

useFreshDatabase();

const date = (y: number, m: number, d: number) => PlainDate.of(y, m, d).unwrap();
const food = Id.of<"Category">(1).unwrap();
const nonNeg = (n: number) => Yen.input.nonNegative(n).unwrap();

type EntryOverrides = Omit<Partial<RecordExpenseInput>, "spent"> & {
  readonly amount?: ReturnType<typeof nonNeg>;
  readonly pointsUsed?: ReturnType<typeof nonNeg>;
};

const entry = ({
  amount = nonNeg(1_200),
  pointsUsed = Yen.zero,
  fromSavings = false,
  ...rest
}: EntryOverrides = {}): RecordExpenseInput => ({
  spent: spentAmount(amount, pointsUsed).unwrap(),
  categoryId: food,
  occurredOn: null,
  memo: null,
  fromSavings,
  source: "web",
  ...rest,
});

/** 2026-12-03（木）09:00 にセットアップし、カテゴリを登録する */
const setUpDeps = async () => {
  const deps = buildDeps(jst("2026-12-03T09:00"));
  await setUp(deps, {
    payday: DayOfMonth.of(25).unwrap(),
    defaultSalary: nonNeg(250_000),
    lunchDailyAmount: nonNeg(500),
    otherCycleAmount: nonNeg(50_000),
    firstCycleOtherAmount: nonNeg(50_000),
    balances: {
      main: Yen.zero,
      debit: Yen.zero,
      suica: Yen.zero,
      paypay: Yen.zero,
      cash: Yen.zero,
      cards: [],
    },
  });
  const category = (name: string, boxId: number, archived = false) => ({
    id: null,
    name: NonEmptyText.of(name).unwrap(),
    budgetBoxId: Id.of<"BudgetBox">(boxId).unwrap(),
    archived,
  });
  await updateCategories(deps, [
    category("食費", 2),
    category("昼ごはん", 1),
    category("旧", 2, true),
  ]);
  deps.clock.set(jst("2026-12-07T21:30"));
  return deps;
};

describe("recordExpense（要件 §5.2）", () => {
  it("発生日を省略すると今日（JST）で記録し、枠の残りと変更回数を更新する", async () => {
    const deps = await setUpDeps();
    const result = await recordExpense(deps, entry({ pointsUsed: nonNeg(300) }));
    expect(result.unwrap()).toMatchObject({
      expense: {
        id: 1,
        cycleId: 1,
        createdAt: deps.clock.now(),
        occurredOn: date(2026, 12, 7),
        spent: { amount: 1_200, pointsUsed: 300 },
        categoryId: 1,
        memo: null,
        source: "web",
      },
      budgetBoxId: 2,
    });
    const state = (await requireSetup(deps.setup)).unwrap();
    expect(state.cycle.expenseChangeCount).toBe(1);
  });

  it("JST の 0 時をまたぐと、日付は JST で決まる（UTC ではまだ前日）", async () => {
    const deps = await setUpDeps();
    deps.clock.set(jst("2026-12-08T00:30"));
    const r = await recordExpense(deps, entry());
    expect(r.unwrap().expense.occurredOn).toBe(date(2026, 12, 8));
  });

  it("発生日・メモ・全額ポイント払いを指定すると、そのとおりに記録する", async () => {
    const deps = await setUpDeps();
    const r = await recordExpense(
      deps,
      entry({
        amount: Yen.zero,
        pointsUsed: nonNeg(800),
        occurredOn: date(2026, 12, 3),
        memo: NonEmptyText.of("ランチ").unwrap(),
      }),
    );
    expect(r.unwrap().expense).toMatchObject({
      spent: { amount: 0, pointsUsed: 800 },
      occurredOn: date(2026, 12, 3),
      memo: "ランチ",
    });
    expect(spentAmount(Yen.zero, Yen.zero)).toEqual(Result.err({ type: "NothingSpent" }));
  });

  it("発生日は今のサイクルの開始日〜今日に限る", async () => {
    const deps = await setUpDeps();
    const outOfRange = Result.err({
      type: "OccurredOnOutOfRange",
      earliest: date(2026, 12, 3),
      latest: date(2026, 12, 7),
    });
    expect(await recordExpense(deps, entry({ occurredOn: date(2026, 12, 2) }))).toEqual(outOfRange);
    expect(await recordExpense(deps, entry({ occurredOn: date(2026, 12, 8) }))).toEqual(outOfRange);
  });

  it("無いカテゴリは CategoryNotFound、アーカイブ済みは CategoryArchived", async () => {
    const deps = await setUpDeps();
    expect(await recordExpense(deps, entry({ categoryId: Id.of<"Category">(9).unwrap() }))).toEqual(
      Result.err({ type: "CategoryNotFound", id: 9 }),
    );
    expect(await recordExpense(deps, entry({ categoryId: Id.of<"Category">(3).unwrap() }))).toEqual(
      Result.err({ type: "CategoryArchived" }),
    );
  });

  it("セットアップ前は NotSetUp。9999-12-26 以降のサイクルは CalendarOutOfRange", async () => {
    const emptyDeps = buildDeps(jst("2026-12-07T21:30"));
    expect(await recordExpense(emptyDeps, entry())).toEqual(Result.err({ type: "NotSetUp" }));

    const deps = await setUpDeps();
    await env.DB.prepare("UPDATE cycles SET started_at = '9999-12-26T00:00:00.000Z'").run();
    deps.clock.set(jst("9999-12-26T10:00"));
    expect(await recordExpense(deps, entry())).toEqual(Result.err({ type: "CalendarOutOfRange" }));
  });
});

describe("recordExpense の合計の上限（要件 §6 合計の上限）", () => {
  const fill = async (cycleId: number, occurredOn: string, count: number) => {
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
       INSERT INTO expenses (cycle_id, occurred_on, amount, points_used, category_id, source, created_at, updated_at)
       SELECT ?, ?, 100000000, 0, 1, 'web', 'x', 'x' FROM n`,
    )
      .bind(count, cycleId, occurredOn)
      .run();
  };

  it("サイクルの合計が 1兆円を超える支出は cycle_expenses で拒み、何も書かない", async () => {
    const deps = await setUpDeps();
    await fill(1, "2026-12-04", 9_999);
    await env.DB.prepare(
      "INSERT INTO expenses (cycle_id, occurred_on, amount, points_used, category_id, source, created_at, updated_at) VALUES (1, '2026-12-05', 99999000, 0, 1, 'web', 'x', 'x')",
    ).run();
    expect((await recordExpense(deps, entry({ amount: nonNeg(1_000) }))).isOk()).toBe(true);
    expect(
      await editExpense(deps, Id.of<"Expense">(10001).unwrap(), {
        amount: nonNeg(1001),
      }),
    ).toEqual(Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" }));
    expect(await recordExpense(deps, entry({ amount: nonNeg(1) }))).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "cycle_expenses" }),
    );
  });

  it("暦週の合計は、前のサイクルの同じ週の支出も合わせて数える（week_expenses）", async () => {
    const deps = await setUpDeps();
    const sql = (query: string) => env.DB.prepare(query).run();
    await sql("UPDATE cycles SET closed_at = '2026-12-03T00:00:00.000Z' WHERE id = 1");
    await sql(
      "INSERT INTO cycles (id, started_at, opening_net_balance) VALUES (99, '2026-11-01T00:00:00.000Z', 0)",
    );
    await fill(99, "2026-12-01", 10_000);
    await sql("UPDATE cycles SET closed_at = '2026-12-01T00:00:00.000Z' WHERE id = 99");
    await sql("UPDATE cycles SET closed_at = NULL WHERE id = 1");

    expect(await recordExpense(deps, entry({ occurredOn: date(2026, 12, 3) }))).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "week_expenses" }),
    );
    const original = (await recordExpense(deps, entry())).unwrap().expense;
    expect(await editExpense(deps, original.id, { occurredOn: date(2026, 12, 3) })).toEqual(
      Result.err({ type: "AboveTotalLimit", scope: "week_expenses" }),
    );
    expect((await recordExpense(deps, entry())).isOk()).toBe(true);
  });
});

describe("明細の変更", () => {
  it("一覧・発生日・金額・ポイント・カテゴリの変更・削除と失敗系", async () => {
    const deps = await setUpDeps();
    const old = (await recordExpense(deps, entry())).unwrap().expense;
    expect((await listExpenses(deps)).unwrap()).toHaveLength(1);
    const categoryId = Id.of<"Category">(2).unwrap();
    expect(
      (
        await editExpense(deps, old.id, {
          categoryId,
          occurredOn: date(2026, 12, 4),
          pointsUsed: nonNeg(50),
        })
      ).unwrap(),
    ).toMatchObject({
      categoryId,
      spent: { amount: 1200, pointsUsed: 50 },
      occurredOn: date(2026, 12, 4),
    });
    expect(await editExpense(deps, old.id, { amount: Yen.zero, pointsUsed: Yen.zero })).toEqual(
      Result.err({ type: "NothingSpent" }),
    );
    expect(await editExpense(deps, old.id, { categoryId: Id.of<"Category">(3).unwrap() })).toEqual(
      Result.err({ type: "CategoryArchived" }),
    );
    expect(await editExpense(deps, old.id, { categoryId: Id.of<"Category">(99).unwrap() })).toEqual(
      Result.err({ type: "CategoryNotFound", id: 99 }),
    );
    expect((await deleteExpense(deps, old.id)).isOk()).toBe(true);
    expect(await deleteExpense(deps, old.id)).toEqual(
      Result.err({ type: "RecordNotFound", resource: "expense" }),
    );
  });

  it("読み取り後に別の操作が明細を削除しても書き戻さない", async () => {
    const deps = await setUpDeps();
    const { cycle } = (await requireSetup(deps.setup)).unwrap();
    const expense = (await recordExpense(deps, entry())).unwrap().expense;
    const directUpdated = await deps.records.updateExpense(
      cycle,
      expense.id,
      { memo: NonEmptyText.of("メモのみ").unwrap() },
      deps.clock.now(),
    );
    expect(directUpdated?.spent).toEqual(expense.spent);
    expect(directUpdated?.memo).toBe("メモのみ");
    const records = {
      ...deps.records,
      updateExpense: async (...args: Parameters<typeof deps.records.updateExpense>) => {
        await deps.records.deleteExpense(args[0], args[1]);
        return deps.records.updateExpense(...args);
      },
    };
    expect(await editExpense({ ...deps, records }, expense.id, { memo: null })).toEqual(
      Result.err({ type: "RecordNotFound", resource: "expense" }),
    );
  });
});
